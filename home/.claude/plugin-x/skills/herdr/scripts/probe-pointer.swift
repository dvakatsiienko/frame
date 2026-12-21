// the system pointer and windows for probe-window.ts: macOS drops clicks posted to an app that is not in front
// (30 Nov: none reached the probe), so a click goes through the real pointer
//   where | move <x> <y> | click <x> <y> <left|right> <count> | scroll <x> <y> <lines>
//   | drag <x> <y> <to x> <to y> | front | raise <pid> | bounds <pid>
//   | screens | hold-front <front pid> <probe pid> <ms>
import AppKit
import CoreGraphics
import Foundation

let args = Array(CommandLine.arguments.dropFirst())
let source = CGEventSource(stateID: .hidSystemState)

func post(_ type: CGEventType, _ at: CGPoint, _ button: CGMouseButton, _ clickState: Int64 = 1) {
    let event = CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: at, mouseButton: button)
    event?.setIntegerValueField(.mouseEventClickState, value: clickState)
    event?.post(tap: .cghidEventTap)
}

func number(_ i: Int) -> Double {
    guard args.count > i, let n = Double(args[i]) else {
        FileHandle.standardError.write("probe-pointer: argument \(i) is not a number\n".data(using: .utf8)!)
        exit(2)
    }
    return n
}

switch args.first {
case "where":
    let p = CGEvent(source: nil)?.location ?? .zero
    print("\(p.x) \(p.y)")
case "move":
    post(.mouseMoved, CGPoint(x: number(1), y: number(2)), .left)
case "click":
    let at = CGPoint(x: number(1), y: number(2))
    let isRight = args.count > 3 && args[3] == "right"
    let count = max(1, Int(number(4)))
    post(.mouseMoved, at, .left)
    usleep(60_000)
    for n in 1...count {
        post(isRight ? .rightMouseDown : .leftMouseDown, at, isRight ? .right : .left, Int64(n))
        usleep(15_000)
        if args.count > 5 {
            usleep(useconds_t(number(5) * 500))
            post(isRight ? .rightMouseDragged : .leftMouseDragged, CGPoint(x: at.x + 1, y: at.y), isRight ? .right : .left)
            usleep(useconds_t(number(5) * 500))
        }
        post(isRight ? .rightMouseUp : .leftMouseUp, at, isRight ? .right : .left, Int64(n))
        if n < count { usleep(90_000) }
    }
case "scroll":
    // whole lines, at a point; which way a sign goes is the mac's own scroll setting
    let at = CGPoint(x: number(1), y: number(2))
    post(.mouseMoved, at, .left)
    usleep(60_000)
    let wheel = CGEvent(scrollWheelEvent2Source: source, units: .line, wheelCount: 1, wheel1: Int32(number(3)), wheel2: 0, wheel3: 0)
    wheel?.location = at
    wheel?.post(tap: .cghidEventTap)
case "drag":
    // pressed at one point, moved in small steps, let go at the other: a single jump is read as a click
    let from = CGPoint(x: number(1), y: number(2)), to = CGPoint(x: number(3), y: number(4))
    post(.mouseMoved, from, .left)
    usleep(60_000)
    post(.leftMouseDown, from, .left)
    for n in 1...20 {
        usleep(15_000)
        let share = Double(n) / 20
        post(.leftMouseDragged, CGPoint(x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share), .left)
    }
    usleep(150_000)
    post(.leftMouseUp, to, .left)
case "front":
    print(NSWorkspace.shared.frontmostApplication?.processIdentifier ?? 0)
case "raise":
    // `NSRunningApplication.activate` from a background process is refused without a word (30 Nov: the probe stayed
    // behind and ate the clicks), so the front goes through System Events
    let source = "tell application \"System Events\" to set frontmost of (first process whose unix id is \(Int(number(1)))) to true"
    var error: NSDictionary?
    NSAppleScript(source: source)?.executeAndReturnError(&error)
    usleep(200_000)
    let isFront = NSWorkspace.shared.frontmostApplication?.processIdentifier == pid_t(number(1))
    print(isFront ? "raised" : "not raised")
    if !isFront { exit(1) }
case "hold-front":
    // a launched app takes the front by itself, so for <ms> the app he had in front is raised back the moment the probe
    // holds it: the last one before the probe, so an app he moved to meanwhile is the one he gets; prints how often it
    // took it and the longest it held it, in ms; a 4th argument, a path, ends it early the moment that file exists
    var front = pid_t(number(1))
    let probe = pid_t(number(2))
    let end = Date().addingTimeInterval(number(3) / 1000)
    let stop = args.count > 4 ? args[4] : nil
    func isStopped() -> Bool { stop.map { FileManager.default.fileExists(atPath: $0) } ?? false }
    var taken = 0, longest = 0.0
    // frontmostApplication updates only while the run loop turns, so the waits spin it
    func spin(_ s: Double) { RunLoop.current.run(until: Date().addingTimeInterval(s)) }
    while Date() < end && !isStopped() {
        let now = NSWorkspace.shared.frontmostApplication?.processIdentifier ?? 0
        if now != probe && now != 0 { front = now }
        if now == probe {
            let since = Date()
            taken += 1
            let back = "tell application \"System Events\" to set frontmost of (first process whose unix id is \(front)) to true"
            var error: NSDictionary?
            NSAppleScript(source: back)?.executeAndReturnError(&error)
            while NSWorkspace.shared.frontmostApplication?.processIdentifier == probe && Date() < end { spin(0.005) }
            longest = max(longest, Date().timeIntervalSince(since) * 1000)
        }
        spin(0.01)
    }
    print("\(taken) \(Int(longest))")
case "bounds":
    let pid = Int(number(1))
    let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
    let main = list.first {
        ($0[kCGWindowOwnerPID as String] as? Int) == pid && ($0[kCGWindowLayer as String] as? Int) == 0
            && ((($0[kCGWindowBounds as String] as? [String: Any])?["Height"] as? Double) ?? 0) > 100
    }
    guard let w = main, let b = w[kCGWindowBounds as String] as? [String: Any] else {
        print("none")
        exit(1)
    }
    print("\(w[kCGWindowNumber as String] ?? 0) \(b["X"] ?? 0) \(b["Y"] ?? 0) \(b["Width"] ?? 0) \(b["Height"] ?? 0)")
case "screens":
    // each screen as `main|side x y w h uuid builtin|external`, in the top-left points `bounds` and clicks use; the main
    // one holds the menu bar; herdr's window.json names its display by that uuid
    let screens = NSScreen.screens
    let top = screens.first?.frame.height ?? 0
    for (i, s) in screens.enumerated() {
        let f = s.frame
        let id = (s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? 0
        let uuid = CGDisplayCreateUUIDFromDisplayID(id).map { CFUUIDCreateString(nil, $0.takeRetainedValue()) as String } ?? "-"
        let kind = CGDisplayIsBuiltin(id) != 0 ? "builtin" : "external"
        print("\(i == 0 ? "main" : "side") \(Int(f.origin.x)) \(Int(top - f.origin.y - f.height)) \(Int(f.width)) \(Int(f.height)) \(uuid.lowercased()) \(kind)")
    }
default:
    print("usage: where | move <x> <y> | click <x> <y> <left|right> <count> | scroll <x> <y> <lines> | drag <x> <y> <to x> <to y> | front | raise <pid> | bounds <pid> | screens | hold-front <front> <probe> <ms>")
    exit(2)
}
