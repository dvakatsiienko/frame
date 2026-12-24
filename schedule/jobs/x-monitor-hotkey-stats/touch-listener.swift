import Carbon.HIToolbox
import Cocoa
import os

// The tap behind touch.swift: every key, click, scroll and move, on a thread of its own, so nothing the chord log does holds it up.
// The callback keeps two numbers in memory and returns; a timer beside it writes the file. An event a program posts carries that
// program's pid, his own carries 0, so an agent's click is no touch.

private let touchKinds: [CGEventType] = [
    .keyDown, .flagsChanged, .leftMouseDown, .rightMouseDown, .otherMouseDown,
    .mouseMoved, .leftMouseDragged, .rightMouseDragged, .otherMouseDragged, .scrollWheel,
]
private let touchFile = FileManager.default.homeDirectoryForCurrentUser
    .appendingPathComponent(".local/state/x-monitor-hotkey-stats/last-touch.json")
private let heardLock = OSAllocatedUnfairLock(initialState: Heard())
nonisolated(unsafe) private var touchTap: CFMachPort?

private func nowMs() -> Int64 { Int64(clock_gettime_nsec_np(CLOCK_REALTIME) / 1_000_000) }

private func macLastAt(_ now: Int64) -> Int64 {
    let ago = touchKinds.map { CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: $0) }.min() ?? .infinity
    return ago.isFinite ? now - Int64(ago * 1000) : 0
}

private let touchHandler: CGEventTapCallBack = { _, type, event, _ in
    if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
        if let touchTap { CGEvent.tapEnable(tap: touchTap, enable: true) }
        return nil
    }
    let isHis = event.getIntegerValueField(.eventSourceUnixProcessID) == 0
    let now = nowMs()
    heardLock.withLock {
        $0.at = now
        if isHis { $0.hisAt = now }
    }
    return Unmanaged.passUnretained(event)
}

private let touchTimer = DispatchSource.makeTimerSource(queue: DispatchQueue(label: "last-touch"))

func startTouch() {
    let mask = touchKinds.reduce(CGEventMask(0)) { $0 | (1 << $1.rawValue) }
    touchTap = CGEvent.tapCreate(
        tap: .cgSessionEventTap, place: .headInsertEventTap, options: .listenOnly,
        eventsOfInterest: mask, callback: touchHandler, userInfo: nil)
    if let touchTap {
        let thread = Thread {
            CFRunLoopAddSource(CFRunLoopGetCurrent(), CFMachPortCreateRunLoopSource(kCFAllocatorDefault, touchTap, 0), .commonModes)
            CGEvent.tapEnable(tap: touchTap, enable: true)
            CFRunLoopRun()
        }
        thread.name = "last-touch tap"
        thread.start()
    } else {
        FileHandle.standardError.write(Data("x-monitor-hotkey-stats: no tap for his last touch\n".utf8))
    }

    try? FileManager.default.createDirectory(at: touchFile.deletingLastPathComponent(), withIntermediateDirectories: true)
    let kept = (try? Data(contentsOf: touchFile)).flatMap { try? JSONDecoder().decode(Touch.self, from: $0) }
    let began = nowMs()
    var book = TouchBook(kept: kept, now: began, macLastAt: macLastAt(began))
    var written: Touch?
    var hasFailed = false
    touchTimer.schedule(deadline: .now(), repeating: .milliseconds(500), leeway: .milliseconds(50))
    touchTimer.setEventHandler {
        let now = nowMs()
        book.look(
            now: now, heard: heardLock.withLock { $0 }, macLastAt: macLastAt(now),
            isTapOn: touchTap.map { CGEvent.tapIsEnabled(tap: $0) } ?? false, areKeysHidden: IsSecureEventInputEnabled())
        // a touch is news at once, the proof of life alone every 3 s, a clock set back too
        if let written, written.touchedAt == book.touch.touchedAt, abs(book.touch.hearsAt - written.hearsAt) < 3_000 { return }
        do {
            try JSONEncoder().encode(book.touch).write(to: touchFile, options: .atomic)
            written = book.touch
            hasFailed = false
        } catch {
            if !hasFailed { FileHandle.standardError.write(Data("x-monitor-hotkey-stats: his last touch is not written: \(error)\n".utf8)) }
            hasFailed = true
        }
    }
    touchTimer.resume()
}
