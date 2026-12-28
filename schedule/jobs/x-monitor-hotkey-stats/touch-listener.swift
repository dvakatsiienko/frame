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

private func ms(_ clock: clockid_t) -> Int64 { Int64(clock_gettime_nsec_np(clock) / 1_000_000) }

private func lookNow() -> Look {
    let ago = touchKinds.map { CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: $0) }.min() ?? .infinity
    return Look(now: ms(CLOCK_MONOTONIC_RAW), awake: ms(CLOCK_UPTIME_RAW), macAgo: ago.isFinite ? Int64(ago * 1000) : .max / 4)
}

private extension Touch {
    func moved(by ms: Int64) -> Touch { Touch(touchedAt: touchedAt + ms, hearsAt: hearsAt + ms) }
}

private let touchHandler: CGEventTapCallBack = { _, type, event, _ in
    if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
        if let touchTap { CGEvent.tapEnable(tap: touchTap, enable: true) }
        return nil
    }
    let isHis = event.getIntegerValueField(.eventSourceUnixProcessID) == 0
    let (now, awake) = (ms(CLOCK_MONOTONIC_RAW), ms(CLOCK_UPTIME_RAW))
    heardLock.withLock {
        $0.at = awake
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
    // when he is at the Mac is his own matter, and the folder may be older than this line
    try? FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: touchFile.deletingLastPathComponent().path)
    let kept = (try? Data(contentsOf: touchFile)).flatMap { try? JSONDecoder().decode(Touch.self, from: $0) }
        .flatMap { $0.isPlausible(at: ms(CLOCK_REALTIME)) ? $0 : nil }
    // the file tells the Mac's date, the book runs on a clock no change of the date moves
    let dateAhead = { ms(CLOCK_REALTIME) - ms(CLOCK_MONOTONIC_RAW) }
    var book = TouchBook(kept: kept?.moved(by: -dateAhead()), first: lookNow())
    var written: Touch?
    var date = TouchDate()
    var mayListen = true
    var hasFailed = false
    touchTimer.schedule(deadline: .now(), repeating: .milliseconds(500), leeway: .milliseconds(50))
    touchTimer.setEventHandler {
        var look = lookNow()
        let isProofDue = written.map { look.now - $0.hearsAt >= 3_000 } ?? true
        // a tap whose permission is gone still reads as on
        if isProofDue { mayListen = CGPreflightListenEventAccess() }
        look.isTapOn = mayListen && (touchTap.map { CGEvent.tapIsEnabled(tap: $0) } ?? false)
        look.areKeysHidden = IsSecureEventInputEnabled()
        book.look(look, heard: heardLock.withLock { $0 })
        // a touch is news at once, the proof of life alone every 3 s
        if written?.touchedAt == book.touch.touchedAt, written?.hearsAt == book.touch.hearsAt || !isProofDue { return }
        do {
            try JSONEncoder().encode(date.dated(book.touch, ahead: dateAhead(), now: look.now)).write(to: touchFile, options: .atomic)
            written = book.touch
            hasFailed = false
        } catch {
            if !hasFailed { FileHandle.standardError.write(Data("x-monitor-hotkey-stats: his last touch is not written: \(error)\n".utf8)) }
            hasFailed = true
        }
    }
    touchTimer.resume()
}
