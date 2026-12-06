/* Web Bluetooth transport for the UV-K10 Pro application service. */
;(function () {
    "use strict";

    const SERVICE_UUID = "0000ff12-0000-1000-8000-00805f9b34fb";
    const WRITE_UUID = "0000fff2-0000-1000-8000-00805f9b34fb";
    const NOTIFY_UUID = "0000fff3-0000-1000-8000-00805f9b34fb";
    const BLE_WRITE_CHUNK_SIZE = 20;
    // Shown in the log: the radio's frame types must match this version
    // (a cached older script misreads them). Keep in step with index.html.
    const PROBE_VERSION = 20;
    // Flow control: the firmware sends its frames in bursts through the
    // PHY6235 bridge (types 0x0C and 0x0D announce another frame of the same
    // burst) and waits for 55 AA 08 <lo> <hi> after the last one: the XOR of
    // the X.25 CRCs of the burst's frames. Nothing else is written during a
    // burst: the bridge fails when a write meets incoming UART data.
    const ACK_TYPE = 0x08;
    const BURST_MORE_TYPES = [0x0C, 0x0D];
    // A burst whose next frame does not come (lost, or stopped by the radio)
    // is acknowledged anyway; a wrong XOR makes the radio send it again.
    // Long enough for frames held up in the bridge when the BLE link slows
    // down (ACK writes then take 80 ms instead of 45).
    const BURST_STALL_MS = 500;
    const STATS_INTERVAL_MS = 5000;
    // The PHY6235 sometimes rejects a write ("GATT operation failed"): the
    // radio would wait 600 ms for this ACK, so send it again once.
    const ACK_RETRY_DELAY_MS = 40;
    const UART_FRAME_MAX_PAYLOAD = 2048;
    const GATT_OPERATION_TIMEOUT_MS = 6000;
    const GATT_RETRY_DELAY_MS = 500;
    const MAX_LOG_LINES = 500;
    const PROPERTY_NAMES = [
        "broadcast", "read", "writeWithoutResponse", "write", "notify", "indicate",
        "authenticatedSignedWrites", "reliableWrite", "writableAuxiliaries"
    ];

    const connectButton = document.getElementById("bleProbeBtn");
    const panel = document.getElementById("bleProbePanel");
    const state = document.getElementById("bleProbeState");
    const stateText = document.getElementById("bleProbeStateText");
    const clearButton = document.getElementById("bleProbeClear");
    const copyButton = document.getElementById("bleProbeCopy");
    const disconnectButton = document.getElementById("bleProbeDisconnect");
    const characteristicsElement = document.getElementById("bleProbeCharacteristics");
    const logElement = document.getElementById("bleProbeLog");

    if (!connectButton || !panel || !state || !stateText || !clearButton ||
        !copyButton || !disconnectButton || !characteristicsElement || !logElement) return;

    let device = null;
    let writeCharacteristic = null;
    let notifyCharacteristic = null;
    let transportReader = null;
    let transportWriter = null;
    let closeTransportReader = null;
    let viewerTransportAttached = false;
    let receivedViewerData = false;
    let notificationCount = 0;
    let receivedByteCount = 0;
    let decodedFrameCount = 0;
    let decodedByteCount = 0;
    let diagnosticTimer = null;
    let statsTimer = null;
    let crcErrorCount = 0;
    let ackCount = 0;
    let ackPending = false;
    let ackCrc = 0;
    let lastWriteAt = 0;
    let ackErrorCount = 0;
    let burstCrc = 0;
    let burstOpen = false;
    let burstStallTimer = null;
    // Writes other than the ACK wait on this while a burst is open.
    let burstGate = null;
    let releaseBurstGate = null;
    const stats = { notifications: 0, rawBytes: 0, frames: 0, appBytes: 0, crcErrors: 0, acks: 0, ackErrors: 0 };
    // Timing of the last stats window, to tell the BLE connection interval
    // (notification gaps) from the radio/bridge turnaround (ACK -> frame).
    const timing = { gapSum: 0, gapCount: 0, gapMin: Infinity, turnSum: 0, turnCount: 0, turnMin: Infinity,
        writeSum: 0, writeCount: 0, sparseFrames: 0 };
    let lastNotificationAt = 0;
    let lastFrameAt = 0;
    let ackWrittenAt = 0;
    const uartFrameBytes = [];
    let connectionAttempt = 0;
    let stateKey = "ble_probe_disconnected";
    const logLines = [];

    function t(key) {
        return window.uvStudioI18n ? window.uvStudioI18n.t(key) : key;
    }

    function timestamp() {
        const now = new Date();
        return now.toLocaleTimeString([], { hour12: false }) +
            "." + String(now.getMilliseconds()).padStart(3, "0");
    }

    function appendLog(message) {
        logLines.push(`[${timestamp()}] ${message}`);
        if (logLines.length > MAX_LOG_LINES) logLines.splice(0, logLines.length - MAX_LOG_LINES);
        logElement.textContent = logLines.join("\n");
        logElement.scrollTop = logElement.scrollHeight;
    }

    function delay(ms) {
        return new Promise(resolve => window.setTimeout(resolve, ms));
    }

    function withTimeout(promise, label) {
        let timer = null;
        const timeout = new Promise((_, reject) => {
            timer = window.setTimeout(() => {
                const error = new Error(`${label} timed out after ${GATT_OPERATION_TIMEOUT_MS / 1000} seconds.`);
                error.name = "TimeoutError";
                reject(error);
            }, GATT_OPERATION_TIMEOUT_MS);
        });
        return Promise.race([promise, timeout]).finally(() => {
            if (timer !== null) window.clearTimeout(timer);
        });
    }

    function compactUuid(uuid) {
        const normalized = String(uuid || "").toLowerCase();
        const bluetoothBase = normalized.match(/^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/);
        return bluetoothBase ? bluetoothBase[1].toUpperCase() : normalized.toUpperCase();
    }

    function activeProperties(characteristic) {
        const properties = characteristic.properties || {};
        return PROPERTY_NAMES.filter(name => properties[name]);
    }

    function setState(nextState, key) {
        state.dataset.state = nextState;
        stateKey = key;
        stateText.setAttribute("data-i18n", key);
        stateText.textContent = t(key);
        connectButton.disabled = nextState === "connecting";
        disconnectButton.hidden = nextState !== "connected";
    }

    function renderCharacteristics(characteristics) {
        characteristicsElement.replaceChildren();
        characteristics.forEach(characteristic => {
            const item = document.createElement("div");
            item.className = "ble-probe-characteristic";
            const uuid = document.createElement("code");
            const properties = document.createElement("span");
            uuid.textContent = compactUuid(characteristic.uuid);
            properties.textContent = activeProperties(characteristic).join(" · ") || "no exposed properties";
            item.append(uuid, properties);
            characteristicsElement.appendChild(item);
        });
        characteristicsElement.hidden = characteristics.length === 0;
    }

    function formatBytes(bytes) {
        return Array.from(bytes, byte => byte.toString(16).padStart(2, "0").toUpperCase()).join(" ");
    }

    function crc16X25(bytes) {
        let crc = 0xFFFF;
        for (const byte of bytes) {
            crc ^= byte;
            for (let bit = 0; bit < 8; bit++) {
                crc = (crc & 1) !== 0 ? (crc >>> 1) ^ 0x8408 : crc >>> 1;
            }
        }
        return (~crc) & 0xFFFF;
    }

    function consumeUartFrames(bytes) {
        uartFrameBytes.push(...bytes);

        while (uartFrameBytes.length >= 2) {
            let start = -1;
            for (let i = 0; i < uartFrameBytes.length - 1; i++) {
                if (uartFrameBytes[i] === 0xAB && uartFrameBytes[i + 1] === 0xCD) {
                    start = i;
                    break;
                }
            }

            if (start < 0) {
                const keepStartByte = uartFrameBytes[uartFrameBytes.length - 1] === 0xAB;
                uartFrameBytes.splice(0, uartFrameBytes.length - (keepStartByte ? 1 : 0));
                return;
            }
            if (start > 0) uartFrameBytes.splice(0, start);
            if (uartFrameBytes.length < 4) return;

            const payloadSize = uartFrameBytes[2] | (uartFrameBytes[3] << 8);
            if (payloadSize > UART_FRAME_MAX_PAYLOAD) {
                uartFrameBytes.shift();
                continue;
            }

            const frameSize = payloadSize + 8;
            if (uartFrameBytes.length < frameSize) return;
            if (uartFrameBytes[frameSize - 2] !== 0xDC || uartFrameBytes[frameSize - 1] !== 0xBA) {
                uartFrameBytes.shift();
                continue;
            }

            const payload = Uint8Array.from(uartFrameBytes.slice(4, 4 + payloadSize));
            const expectedCrc = uartFrameBytes[4 + payloadSize] |
                (uartFrameBytes[5 + payloadSize] << 8);
            if (crc16X25(payload) !== expectedCrc) {
                crcErrorCount++;
                uartFrameBytes.shift();
                continue;
            }

            decodedFrameCount++;
            decodedByteCount += payload.byteLength;
            uartFrameBytes.splice(0, frameSize);
            const now = performance.now();
            if (ackWrittenAt > lastFrameAt) {
                const turnaround = now - ackWrittenAt;
                timing.turnSum += turnaround;
                timing.turnCount++;
                timing.turnMin = Math.min(timing.turnMin, turnaround);
            }
            lastFrameAt = now;
            const burstMore = BURST_MORE_TYPES.includes(payload[3]);
            if (payload[3] === 0x09 || payload[3] === 0x0B || burstMore) {
                timing.sparseFrames++;
            }
            burstCrc ^= expectedCrc;
            if (burstMore) openBurst();
            else closeBurst();
            transportReader?.enqueue(payload);
        }
    }

    function openBurst() {
        if (!burstOpen) {
            burstOpen = true;
            burstGate = new Promise(resolve => { releaseBurstGate = resolve; });
        }
        if (burstStallTimer !== null) window.clearTimeout(burstStallTimer);
        burstStallTimer = window.setTimeout(() => {
            burstStallTimer = null;
            closeBurst();
        }, BURST_STALL_MS);
    }

    // Ends the burst: the ACK is queued first, then the writes held during
    // the burst (keys) follow it.
    function closeBurst(ack = true) {
        if (burstStallTimer !== null) window.clearTimeout(burstStallTimer);
        burstStallTimer = null;
        const crc = burstCrc;
        burstCrc = 0;
        burstOpen = false;
        if (ack) sendAck(crc);
        releaseBurstGate?.();
        releaseBurstGate = null;
        burstGate = null;
    }

    function sendAck(crc, retry = false) {
        ackCrc = crc;
        lastWriteAt = performance.now();
        if (ackPending || !transportWriter) return;
        ackPending = true;
        // Coalesced: when the GATT queue is busy, only the newest CRC is sent.
        let writeStartedAt = 0;
        transportWriter.writeLatest(() => {
            ackPending = false;
            ackCount++;
            writeStartedAt = performance.now();
            return Uint8Array.of(0x55, 0xAA, ACK_TYPE, ackCrc & 0xFF, (ackCrc >> 8) & 0xFF);
        }).then(() => {
            ackWrittenAt = performance.now();
            timing.writeSum += ackWrittenAt - writeStartedAt;
            timing.writeCount++;
        }).catch(error => {
            ackPending = false;
            ackErrorCount++;
            if (ackErrorCount <= 3) {
                appendLog(`ACK write failed${retry ? " (retry)" : ""}: ${error?.message || error}`);
            }
            if (!retry && device?.gatt?.connected) {
                const failedCrc = ackCrc;
                window.setTimeout(() => {
                    if (ackCrc === failedCrc && !ackPending && viewerTransportAttached) sendAck(failedCrc, true);
                }, ACK_RETRY_DELAY_MS);
            }
        });
    }

    function logLinkStats() {
        const frames = decodedFrameCount - stats.frames;
        const notifications = notificationCount - stats.notifications;
        const rawBytes = receivedByteCount - stats.rawBytes;
        const appBytes = decodedByteCount - stats.appBytes;
        const crcErrors = crcErrorCount - stats.crcErrors;
        const acks = ackCount - stats.acks;
        const ackErrors = ackErrorCount - stats.ackErrors;
        Object.assign(stats, {
            notifications: notificationCount, rawBytes: receivedByteCount, frames: decodedFrameCount,
            appBytes: decodedByteCount, crcErrors: crcErrorCount, acks: ackCount, ackErrors: ackErrorCount
        });
        const snapshot = { ...timing };
        Object.assign(timing, { gapSum: 0, gapCount: 0, gapMin: Infinity, turnSum: 0, turnCount: 0, turnMin: Infinity,
            writeSum: 0, writeCount: 0, sparseFrames: 0 });
        if (!frames && !notifications && !crcErrors && !ackErrors) return;
        const seconds = STATS_INTERVAL_MS / 1000;
        const avgNotification = notifications ? (rawBytes / notifications).toFixed(1) : "0";
        const ms = (sum, count) => count ? Math.round(sum / count) : "-";
        const min = value => Number.isFinite(value) ? Math.round(value) : "-";
        const avgFrame = frames ? Math.round(appBytes / frames) : 0;
        appendLog(`Link: ${(frames / seconds).toFixed(1)} frames/s (${snapshot.sparseFrames} sparse, avg ${avgFrame} B), ${Math.round(appBytes / seconds)} B/s decoded, ` +
            `${notifications} notifications (avg ${avgNotification} B), ${crcErrors} CRC error${crcErrors === 1 ? "" : "s"}, ${acks} ACKs, ${ackErrors} ACK write error${ackErrors === 1 ? "" : "s"}.`);
        appendLog(`Timing: notification gap avg ${ms(snapshot.gapSum, snapshot.gapCount)} ms (min ${min(snapshot.gapMin)}), ` +
            `ACK written -> next frame avg ${ms(snapshot.turnSum, snapshot.turnCount)} ms (min ${min(snapshot.turnMin)}), ` +
            `ACK write ${ms(snapshot.writeSum, snapshot.writeCount)} ms.`);
    }

    function onNotification(event) {
        const value = event.target.value;
        const bytes = new Uint8Array(value.byteLength);
        bytes.set(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
        notificationCount++;
        receivedByteCount += bytes.byteLength;
        const now = performance.now();
        if (lastNotificationAt > 0 && now - lastNotificationAt < 2000) {
            const gap = now - lastNotificationAt;
            timing.gapSum += gap;
            timing.gapCount++;
            timing.gapMin = Math.min(timing.gapMin, gap);
        }
        lastNotificationAt = now;
        if (!receivedViewerData) {
            receivedViewerData = true;
            appendLog(`Live Viewer data received on FFF3 (${bytes.byteLength} byte${bytes.byteLength === 1 ? "" : "s"} in the first notification).`);
            diagnosticTimer = window.setTimeout(() => {
                diagnosticTimer = null;
                appendLog(`FFF3 diagnostic: ${notificationCount} notification${notificationCount === 1 ? "" : "s"}, ${receivedByteCount} raw bytes; ${decodedFrameCount} UART frames, ${decodedByteCount} application bytes decoded in 2 seconds.`);
            }, 2000);
        }
        if (notificationCount <= 3) appendLog(`RX FFF3 #${notificationCount} · ${formatBytes(bytes)}`);
        consumeUartFrames(bytes);
    }

    function createTransportReader() {
        const chunks = [];
        const pendingReads = [];
        let closed = false;

        function finish() {
            if (closed) return;
            closed = true;
            chunks.length = 0;
            while (pendingReads.length) pendingReads.shift()({ value: undefined, done: true });
        }

        closeTransportReader = finish;
        return {
            enqueue(value) {
                if (closed) return;
                if (pendingReads.length) {
                    pendingReads.shift()({ value, done: false });
                } else {
                    chunks.push(value);
                }
            },
            read() {
                if (chunks.length) return Promise.resolve({ value: chunks.shift(), done: false });
                if (closed) return Promise.resolve({ value: undefined, done: true });
                return new Promise(resolve => pendingReads.push(resolve));
            },
            cancel() {
                finish();
                return Promise.resolve();
            },
            releaseLock() {}
        };
    }

    function createTransportWriter(characteristic) {
        let closed = false;
        let writeChain = Promise.resolve();
        // The first writes of a session are logged with their duration: a
        // link that dies on the first frame shows what was in flight.
        let loggedWrites = 0;

        const canWriteWithoutResponse = !!characteristic.properties?.writeWithoutResponse &&
            typeof characteristic.writeValueWithoutResponse === "function";

        async function writeChunk(chunk, preferWithoutResponse = false) {
            if (!device?.gatt?.connected) throw new Error("BLE GATT is disconnected.");
            const startedAt = performance.now();
            if (preferWithoutResponse && canWriteWithoutResponse) {
                await characteristic.writeValueWithoutResponse(chunk);
            } else if (characteristic.properties?.write && typeof characteristic.writeValueWithResponse === "function") {
                await characteristic.writeValueWithResponse(chunk);
            } else if (characteristic.properties?.writeWithoutResponse && typeof characteristic.writeValueWithoutResponse === "function") {
                await characteristic.writeValueWithoutResponse(chunk);
            } else {
                await characteristic.writeValue(chunk);
            }
            if (loggedWrites < 4) {
                loggedWrites++;
                appendLog(`TX FFF2 #${loggedWrites} · ${formatBytes(chunk)} (written in ${Math.round(performance.now() - startedAt)} ms)`);
            }
        }

        // Every GATT write goes through one chain: Chromium rejects a write
        // while another one is pending on the same characteristic.
        function enqueue(task) {
            const operation = writeChain.then(async () => {
                if (closed) throw new Error("BLE writer is closed.");
                await task();
            });
            writeChain = operation.catch(() => {});
            return operation;
        }

        return {
            withoutResponse: canWriteWithoutResponse,
            write(data) {
                const source = data instanceof Uint8Array
                    ? data
                    : new Uint8Array(data.buffer || data, data.byteOffset || 0, data.byteLength);
                const bytes = new Uint8Array(source.byteLength);
                bytes.set(source);
                return (async () => {
                    // Not during a burst: the radio is sending.
                    while (burstGate) await burstGate;
                    lastWriteAt = performance.now();
                    return enqueue(async () => {
                        for (let offset = 0; offset < bytes.length; offset += BLE_WRITE_CHUNK_SIZE) {
                            await writeChunk(bytes.slice(offset, offset + BLE_WRITE_CHUNK_SIZE));
                        }
                    });
                })();
            },
            // Small control message built when its turn comes, written
            // without response when FFF2 allows it.
            writeLatest(build) {
                return enqueue(async () => {
                    const bytes = build();
                    if (bytes) await writeChunk(bytes, true);
                });
            },
            close() {
                closed = true;
                return writeChain;
            },
            releaseLock() {}
        };
    }

    function detachViewerTransport() {
        if (!viewerTransportAttached && !transportReader && !transportWriter) return;
        viewerTransportAttached = false;
        if (diagnosticTimer !== null) window.clearTimeout(diagnosticTimer);
        diagnosticTimer = null;
        if (statsTimer !== null) window.clearInterval(statsTimer);
        statsTimer = null;
        ackPending = false;
        lastWriteAt = 0;
        closeBurst(false);
        uartFrameBytes.length = 0;
        closeTransportReader?.();
        closeTransportReader = null;
        transportReader = null;
        transportWriter = null;
        window.dispatchEvent(new CustomEvent("uvstudio:bleviewerdisconnected"));
    }

    function resetConnectionReferences() {
        if (notifyCharacteristic) {
            notifyCharacteristic.removeEventListener("characteristicvaluechanged", onNotification);
        }
        writeCharacteristic = null;
        notifyCharacteristic = null;
        if (device) device.removeEventListener("gattserverdisconnected", onGattDisconnected);
        device = null;
    }

    function onGattDisconnected() {
        const disconnectedName = device?.name || "BLE device";
        detachViewerTransport();
        resetConnectionReferences();
        setState("disconnected", "ble_probe_disconnected");
        appendLog(`${disconnectedName}: GATT disconnected.`);
    }

    async function disconnectProbe(options = {}) {
        connectionAttempt++;
        const activeDevice = device;
        const activeNotify = notifyCharacteristic;
        if (activeNotify) {
            activeNotify.removeEventListener("characteristicvaluechanged", onNotification);
            try { await activeNotify.stopNotifications(); } catch (_) {}
        }
        if (activeDevice) activeDevice.removeEventListener("gattserverdisconnected", onGattDisconnected);
        if (activeDevice?.gatt?.connected) activeDevice.gatt.disconnect();
        detachViewerTransport();
        resetConnectionReferences();
        setState("disconnected", "ble_probe_disconnected");
        if (options.log !== false) appendLog("BLE probe disconnected.");
    }

    async function connectAndDiscoverService(selectedDevice, attempt) {
        let lastError = null;

        for (let pass = 0; pass < 2; pass++) {
            if (pass > 0) {
                if (selectedDevice.gatt.connected) selectedDevice.gatt.disconnect();
                await delay(GATT_RETRY_DELAY_MS);
                if (attempt !== connectionAttempt) return null;
            }

            try {
                const server = await withTimeout(selectedDevice.gatt.connect(), "GATT connection");
                if (attempt !== connectionAttempt) return null;
                appendLog(pass === 0 ? "GATT connected." : "GATT reconnected for the second discovery attempt.");
                appendLog(`Discovering service FF12 (attempt ${pass + 1}/2).`);

                let service;
                if (pass === 0) {
                    service = await withTimeout(
                        server.getPrimaryService(SERVICE_UUID),
                        "FF12 service discovery"
                    );
                } else {
                    // Use the plural discovery path on retry. Chromium and
                    // CoreBluetooth do not always recover the cached single-
                    // service request after an abruptly dropped GATT link.
                    const services = await withTimeout(
                        server.getPrimaryServices(),
                        "GATT service enumeration"
                    );
                    service = services.find(candidate =>
                        candidate.uuid.toLowerCase() === SERVICE_UUID
                    );
                    if (!service) throw new Error("Service FF12 was not exposed after reconnecting.");
                }

                return { server, service };
            } catch (error) {
                lastError = error;
                if (pass === 0) {
                    appendLog(`${error?.message || error} Resetting the GATT link and retrying once.`);
                }
            }
        }

        throw lastError || new Error("Unable to discover service FF12.");
    }

    async function connectProbe() {
        panel.hidden = false;
        panel.scrollIntoView({ behavior: "smooth", block: "nearest" });

        if (!("bluetooth" in navigator)) {
            appendLog("Web Bluetooth is unavailable in this browser. Use desktop Chrome or Edge over HTTPS/localhost.");
            setState("disconnected", "ble_probe_disconnected");
            return;
        }

        if (device?.gatt?.connected) {
            appendLog("The BLE probe is already connected.");
            return;
        }

        const attempt = ++connectionAttempt;
        setState("connecting", "ble_probe_connecting");
        appendLog(`BLE probe v${PROBE_VERSION}. Opening the Bluetooth device chooser (all nearby BLE devices). Live Viewer traffic will use FFF2/FFF3 after connection.`);

        try {
            const selectedDevice = await navigator.bluetooth.requestDevice({
                // Do not filter during bring-up: the PHY6235 may advertise
                // before publishing its UV-K10 name or the FF12 service UUID.
                // GATT discovery below still requires FF12 before the probe
                // can report a compatible application service.
                acceptAllDevices: true,
                optionalServices: [SERVICE_UUID]
            });
            if (attempt !== connectionAttempt) return;

            device = selectedDevice;
            appendLog(`Selected ${device.name || "unnamed device"} (${device.id}).`);

            const connection = await connectAndDiscoverService(device, attempt);
            if (!connection || attempt !== connectionAttempt) return;
            const { service } = connection;
            device.addEventListener("gattserverdisconnected", onGattDisconnected);
            appendLog(`Service ${compactUuid(service.uuid)} discovered.`);
            const characteristics = await service.getCharacteristics();
            renderCharacteristics(characteristics);
            characteristics.forEach(characteristic => {
                const properties = activeProperties(characteristic);
                appendLog(`${compactUuid(characteristic.uuid)}: ${properties.join(", ") || "no exposed properties"}.`);
            });

            writeCharacteristic = characteristics.find(characteristic =>
                characteristic.uuid.toLowerCase() === WRITE_UUID
            ) || await service.getCharacteristic(WRITE_UUID);
            notifyCharacteristic = characteristics.find(characteristic =>
                characteristic.uuid.toLowerCase() === NOTIFY_UUID
            ) || await service.getCharacteristic(NOTIFY_UUID);

            const notifyProperties = notifyCharacteristic.properties || {};
            if (!notifyProperties.notify && !notifyProperties.indicate) {
                throw new Error("FFF3 does not expose notify or indicate.");
            }
            const writeProperties = writeCharacteristic.properties || {};
            if (!writeProperties.write && !writeProperties.writeWithoutResponse) {
                throw new Error("FFF2 does not expose a write property.");
            }

            receivedViewerData = false;
            notificationCount = 0;
            receivedByteCount = 0;
            decodedFrameCount = 0;
            decodedByteCount = 0;
            crcErrorCount = 0;
            ackCount = 0;
            ackPending = false;
            lastWriteAt = 0;
            ackErrorCount = 0;
            closeBurst(false);
            Object.keys(stats).forEach(key => { stats[key] = 0; });
            Object.assign(timing, { gapSum: 0, gapCount: 0, gapMin: Infinity, turnSum: 0, turnCount: 0, turnMin: Infinity,
                writeSum: 0, writeCount: 0, sparseFrames: 0 });
            lastNotificationAt = 0;
            lastFrameAt = 0;
            ackWrittenAt = 0;
            uartFrameBytes.length = 0;
            transportReader = createTransportReader();
            transportWriter = createTransportWriter(writeCharacteristic);
            appendLog(`Frame ACKs use FFF2 ${transportWriter.withoutResponse ? "write without response" : "write with response"}.`);
            notifyCharacteristic.addEventListener("characteristicvaluechanged", onNotification);
            await notifyCharacteristic.startNotifications();
            if (attempt !== connectionAttempt) return;
            viewerTransportAttached = true;
            statsTimer = window.setInterval(logLinkStats, STATS_INTERVAL_MS);
            window.dispatchEvent(new CustomEvent("uvstudio:bleviewerconnected", {
                detail: {
                    device,
                    reader: transportReader,
                    writer: transportWriter
                }
            }));
            setState("connected", "ble_probe_listening");
            appendLog("Live Viewer attached: commands and keepalives use FFF2; screen data uses FFF3.");
        } catch (error) {
            if (attempt !== connectionAttempt) return;
            const cancelled = error?.name === "NotFoundError";
            appendLog(cancelled
                ? "Device selection cancelled or no compatible K10 was found."
                : `BLE error (${error?.name || "Error"}): ${error?.message || error}`);
            if (!cancelled && device) {
                // GATT connects but the services never come: the PHY6235 is
                // wedged and only a power cycle of the module clears it.
                appendLog("The radio's BLE module looks stuck: set BT to OFF then ON in the radio menu " +
                    "(or restart the radio), then connect again.");
            }
            await disconnectProbe({ log: false });
        }
    }

    async function copyLog() {
        const text = logLines.join("\n");
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
            const original = copyButton.textContent;
            copyButton.textContent = "✓";
            window.setTimeout(() => { copyButton.textContent = original; }, 900);
        } catch (error) {
            appendLog(`Unable to copy the log: ${error?.message || error}`);
        }
    }

    connectButton.addEventListener("click", () => { void connectProbe(); });
    disconnectButton.addEventListener("click", () => { void disconnectProbe(); });
    clearButton.addEventListener("click", () => {
        logLines.length = 0;
        logElement.textContent = "";
    });
    copyButton.addEventListener("click", () => { void copyLog(); });
    window.addEventListener("uvstudio:languagechange", () => {
        stateText.textContent = t(stateKey);
    });

    window.UVStudioBleProbe = Object.freeze({
        disconnect: disconnectProbe,
        isConnected() {
            return !!device?.gatt?.connected;
        },
        // True during a burst or within ms of the last write (ACK, keepalive,
        // key): the radio may still be replying to it.
        wroteWithin(ms) {
            return burstOpen || (lastWriteAt > 0 && performance.now() - lastWriteAt < ms);
        }
    });
})();
