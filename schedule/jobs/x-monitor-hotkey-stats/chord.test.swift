import CoreGraphics
import Foundation

// Run: bun run monitor-hotkey:test. Plain swiftc has no test framework, so a failure prints the
// case, what came out and what was expected, and the exit code turns the build red.

enum Key {
    static let cmd: Int64 = 55, rcmd: Int64 = 54, shift: Int64 = 56, opt: Int64 = 58, ctrl: Int64 = 59
}

enum Ev {
    case down(Int64, CGEventFlags)
    case up(Int64, CGEventFlags)
    case key
    // the clock moves on, in seconds
    case wait(TimeInterval)
}

// Feeds a physical sequence through the state machine and returns every bare modifier logged.
func replay(_ events: [Ev]) -> [String] {
    var bare = BareModifier()
    var logged: [String] = []
    var clock: TimeInterval = 0
    for e in events {
        switch e {
        case let .down(code, flags), let .up(code, flags):
            if let name = bare.flagsChanged(flags, code, at: clock) { logged.append(name) }
        case .key:
            bare.keyDown(at: clock)
        case let .wait(seconds):
            clock += seconds
        }
    }
    return logged
}

nonisolated(unsafe) var failures = 0

func expect<T: Equatable>(_ name: String, _ actual: T, _ expected: T) {
    guard actual != expected else { return }
    failures += 1
    print("✗ \(name)\n    got      \(actual)\n    expected \(expected)")
}

let none: CGEventFlags = []

// one look at `at`: what the tap got by then, his or anyone's, and the Mac's own newest event; `slept` is how long the Mac slept before
struct Seen {
    var at: Int64, his: Int64 = 0, anyone: Int64 = 0, mac: Int64 = 0, isOn = true, isHidden = false, slept: Int64 = 0
}

func touchAfter(_ all: [Seen], kept: Touch? = nil, start: Int64 = 100_000, mac: Int64 = 0) -> Touch {
    var book = TouchBook(kept: kept, first: Look(now: start, awake: start, macAgo: start - mac))
    for s in all {
        let awake = s.at - s.slept
        book.look(
            Look(now: s.at, awake: awake, macAgo: awake - max(s.mac, s.his, s.anyone), isTapOn: s.isOn, areKeysHidden: s.isHidden),
            heard: Heard(at: max(s.his, s.anyone), hisAt: s.his))
    }
    return book.touch
}

@main
enum ChordTest {
    static func main() {
        expect("a modifier tapped alone counts once", replay([
            .down(Key.rcmd, .maskCommand), .up(Key.rcmd, none),
        ]), ["rcmd"])

        expect("a modifier with a key pressed under it does not count", replay([
            .down(Key.cmd, .maskCommand), .key, .up(Key.cmd, none),
        ]), [])

        expect("releasing the first modifier of a chord does not count the one left held", replay([
            .down(Key.shift, .maskShift), .down(Key.cmd, [.maskShift, .maskCommand]), .key,
            .up(Key.cmd, .maskShift), .up(Key.shift, none),
        ]), [])

        expect("two modifiers pressed and released with no key do not count", replay([
            .down(Key.ctrl, .maskControl), .down(Key.opt, [.maskControl, .maskAlternate]),
            .up(Key.opt, .maskControl), .up(Key.ctrl, none),
        ]), [])

        expect("the second cmd key joining the first does not count", replay([
            .down(Key.cmd, .maskCommand), .down(Key.rcmd, .maskCommand),
            .up(Key.rcmd, .maskCommand), .up(Key.cmd, none),
        ]), [])

        expect("a bare tap right after a chord still counts", replay([
            .down(Key.rcmd, .maskCommand), .key, .up(Key.rcmd, none),
            .down(Key.rcmd, .maskCommand), .up(Key.rcmd, none),
        ]), ["rcmd"])

        expect("an unbound bare modifier is not logged", replay([
            .down(Key.cmd, .maskCommand), .up(Key.cmd, none),
            .down(Key.opt, .maskAlternate), .up(Key.opt, none),
        ]), [])

        expect("rcmd held past the hold-to-talk line counts though keys arrive under it", replay([
            .down(Key.rcmd, .maskCommand), .wait(0.4), .key, .key, .up(Key.rcmd, none),
        ]), ["rcmd"])

        expect("rcmd with a key inside the hold-to-talk line is a chord, not a press", replay([
            .down(Key.rcmd, .maskCommand), .wait(0.1), .key, .up(Key.rcmd, none),
        ]), [])

        expect("opt on a digit is a typed character", chordFor(.maskAlternate, 25), nil)
        expect("opt+shift on a symbol is a typed character", chordFor([.maskAlternate, .maskShift], 27), nil)
        expect("a bound opt digit still logs", chordFor(.maskAlternate, 18), "opt+1")
        expect("opt on a non-printable key logs", chordFor(.maskAlternate, 51), "opt+backspace")

        let bindings = Bindings([
            Binding(mods: "", key: "f4", action: "read", feature: "read aloud", scope: nil, until: nil),
            Binding(mods: "", key: "esc", action: "dismiss", feature: nil, scope: nil, until: nil),
            Binding(mods: "", key: "esc", action: "hideToasts", feature: nil, scope: ["cursor.app"], until: nil),
            Binding(mods: "opt", key: "esc", action: "speak", feature: "read aloud", scope: nil, until: "2026-09-28"),
        ], now: "2026-09-29T22:41")
        expect("a press takes its binding's feature", bindings.feature(of: "f4", in: "any"), "read aloud")
        expect("an unset feature falls back to the action", bindings.feature(of: "esc", in: "chrome"), "dismiss")
        expect("an in-app binding wins inside its app", bindings.feature(of: "esc", in: "cursor.app"), "hideToasts")
        expect("an ended binding stamps nothing", bindings.feature(of: "opt+esc", in: "any"), nil)

        expect("bare f1 logs", chordFor(none, 122), "f1")
        expect("bare f12 logs", chordFor(none, 111), "f12")
        expect("bare esc logs", chordFor(none, 53), "esc")
        expect("a bare letter is dropped", chordFor(none, 0), nil)
        expect("a shifted letter is dropped", chordFor(.maskShift, 0), nil)
        expect("a bare digit is dropped", chordFor(none, 18), nil)
        expect("a bare symbol is dropped", chordFor(none, 44), nil)
        expect("bare return is dropped", chordFor(none, 36), nil)
        expect("bare f13 is dropped", chordFor(none, 105), nil)
        expect("a modifier chord still logs", chordFor([.maskShift, .maskCommand], 21), "shift+cmd+4")

        expect("his touch moves the time, and the job hears", touchAfter([Seen(at: 110_000, his: 109_900)]),
               Touch(touchedAt: 109_900, hearsAt: 110_000))
        expect("a program's own event is no touch", touchAfter([Seen(at: 110_000, anyone: 109_900)]),
               Touch(touchedAt: 100_000, hearsAt: 110_000))
        expect("nothing at all is still hearing", touchAfter([Seen(at: 700_000)]), Touch(touchedAt: 100_000, hearsAt: 700_000))
        let off = Seen(at: 110_000, mac: 109_000, isOn: false)
        expect("a tap macOS switched off hears nothing", touchAfter([off]), Touch(touchedAt: 100_000, hearsAt: 100_000))
        expect("on again, what the Mac counted meanwhile counts", touchAfter([off, Seen(at: 120_000, mac: 115_000)]),
               Touch(touchedAt: 115_000, hearsAt: 120_000))
        let hidden = Seen(at: 700_000, isHidden: true)
        expect("the keys hidden for ten minutes, nothing touched: it hears, and he is away", touchAfter([hidden]),
               Touch(touchedAt: 100_000, hearsAt: 700_000))
        expect("a hidden key is his touch at the next look",
               touchAfter([hidden, Seen(at: 700_500, mac: 700_300, isHidden: true)]), Touch(touchedAt: 700_300, hearsAt: 700_500))
        expect("the hidden key that ends the password counts too", touchAfter([hidden, Seen(at: 700_500, mac: 700_300)]),
               Touch(touchedAt: 700_300, hearsAt: 700_500))
        let typed = [110_000, 112_000, 114_000, 116_000].map { Seen(at: $0, mac: $0 - 1_000, isHidden: true) }
        expect("a whole hidden password makes no deaf tap", touchAfter(typed + [Seen(at: 117_000, mac: 115_000)]),
               Touch(touchedAt: 115_000, hearsAt: 117_000))
        expect("hidden keys with the tap off: not hearing",
               touchAfter([Seen(at: 700_000, isOn: false, isHidden: true)]), Touch(touchedAt: 100_000, hearsAt: 100_000))
        expect("a hotkey another app took is nobody's touch, and the job still hears",
               touchAfter([Seen(at: 110_000, mac: 109_000), Seen(at: 700_000, mac: 109_000)]), Touch(touchedAt: 100_000, hearsAt: 700_000))
        let missed = [Seen(at: 110_000, mac: 109_000), Seen(at: 112_000, mac: 111_000), Seen(at: 114_000, mac: 113_000)]
        expect("three events in a row never heard: deaf", touchAfter(missed), Touch(touchedAt: 100_000, hearsAt: 112_000))
        let left = missed + [Seen(at: 174_000, mac: 113_000)]
        expect("three hotkeys another app took, then a quiet minute: it hears, and the last of them may be his",
               touchAfter(left), Touch(touchedAt: 113_000, hearsAt: 174_000))
        expect("a tap that is deaf after all says so at the next miss",
               touchAfter(left + [Seen(at: 200_000, mac: 199_500)]), Touch(touchedAt: 113_000, hearsAt: 174_000))
        expect("one heard again ends it", touchAfter(missed + [Seen(at: 116_000, his: 115_900)]), Touch(touchedAt: 115_900, hearsAt: 116_000))
        expect("a program's event ends it: that one is no touch, the missed one may be his",
               touchAfter(missed + [Seen(at: 116_000, anyone: 115_900)]), Touch(touchedAt: 113_000, hearsAt: 116_000))
        expect("hidden keys, and all the tap got was a program's click", touchAfter([
            Seen(at: 110_000, anyone: 109_900, isHidden: true), Seen(at: 120_000, mac: 109_900),
        ]), Touch(touchedAt: 100_000, hearsAt: 120_000))
        expect("a sleep before the job hears again moves no touch", touchAfter([
            Seen(at: 110_000, mac: 109_000, isHidden: true), Seen(at: 7_320_000, mac: 109_000, slept: 7_200_000),
        ]), Touch(touchedAt: 109_000, hearsAt: 7_320_000))
        var date = TouchDate()
        let dates = [(100, 0, 200), (100, 60, 300), (100, -150, 310), (305, -150, 310)].map {
            date.dated(Touch(touchedAt: $0.0, hearsAt: $0.2), ahead: $0.1, now: $0.2).touchedAt
        }
        expect("a touch keeps its date when the clock is set forward, and never lies ahead of it", dates, [100, 100, 100, 155])
        var early = TouchDate()
        let again = [(300, 0, 310), (300, -150, 320)].map {
            early.dated(Touch(touchedAt: $0.0, hearsAt: $0.2), ahead: $0.1, now: $0.2).touchedAt
        }
        expect("the same touch is dated anew once the clock was set back before it", again, [300, 150])
        expect("keys hidden: a program's event the Mac counted half a second later is no touch",
               touchAfter([Seen(at: 110_000, anyone: 109_000, mac: 109_500, isHidden: true)]), Touch(touchedAt: 100_000, hearsAt: 110_000))
        let naps = [3_600_000, 7_200_000, 10_800_000].map { Seen(at: 110_000 + $0, slept: $0) }
        expect("three naps of the Mac are no touch and no deaf tap", touchAfter(naps), Touch(touchedAt: 100_000, hearsAt: 10_910_000))
        let old = Touch(touchedAt: 40_000, hearsAt: 90_000)
        expect("a job that starts again keeps his last touch", touchAfter([], kept: old, mac: 40_000), Touch(touchedAt: 40_000, hearsAt: 100_000))
        expect("a kept touch from ahead of now is now", touchAfter([], kept: Touch(touchedAt: 150_000, hearsAt: 90_000), mac: 40_000),
               Touch(touchedAt: 100_000, hearsAt: 100_000))
        expect("a touch while the job was down counts", touchAfter([], kept: old, mac: 95_000), Touch(touchedAt: 95_000, hearsAt: 100_000))
        expect("a kept time no clock could give is no file", [(1, 1), (-1, 1), (1, .max)].map {
            Touch(touchedAt: $0.0, hearsAt: $0.1).isPlausible(at: 100_000)
        }, [true, false, false])
        expect("no file yet: he is here", touchAfter([], mac: 5_000), Touch(touchedAt: 100_000, hearsAt: 100_000))

        if failures > 0 {
            print("x-monitor-hotkey-stats: \(failures) failed")
            exit(1)
        }
        print("x-monitor-hotkey-stats: all passed")
    }
}
