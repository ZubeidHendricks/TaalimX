import SwiftUI

/// Shared motion vocabulary: springs (never linear), and a reduced-motion fallback.
enum Motion {
    static let snappy = Animation.snappy(duration: 0.3)
    static let gentle = Animation.spring(duration: 0.45, bounce: 0.15)
    static let bouncy = Animation.bouncy(duration: 0.5, extraBounce: 0.1)

    static func choose(_ animation: Animation, reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeInOut(duration: 0.15) : animation
    }
}

extension View {
    /// Spring animation that becomes a short cross-fade when Reduce Motion is on.
    func springy<V: Equatable>(_ value: V, _ animation: Animation = Motion.snappy) -> some View {
        modifier(SpringyModifier(value: value, animation: animation))
    }
}

private struct SpringyModifier<V: Equatable>: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let value: V
    let animation: Animation

    func body(content: Content) -> some View {
        content.animation(Motion.choose(animation, reduceMotion: reduceMotion), value: value)
    }
}

/// One-shot particle burst. Plays once, then stops drawing (the resting state is empty).
struct ConfettiBurst: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    var count = 70
    var duration: Double = 1.8

    @State private var startDate = Date()
    @State private var finished = false
    @State private var particles: [Particle] = []

    private struct Particle {
        let angle: Double
        let speed: Double
        let spin: Double
        let size: CGSize
        let color: Color
    }

    var body: some View {
        Group {
            if reduceMotion || finished {
                Color.clear
            } else {
                TimelineView(.animation) { timeline in
                    Canvas { context, size in
                        let t = timeline.date.timeIntervalSince(startDate)
                        let origin = CGPoint(x: size.width / 2, y: size.height * 0.32)
                        let fade = max(0, 1 - t / duration)
                        for p in particles {
                            // Projectile motion with gravity, launched upwards in a fan
                            let x = origin.x + cos(p.angle) * p.speed * t
                            let y = origin.y + sin(p.angle) * p.speed * t + 520 * t * t
                            var ctx = context
                            ctx.opacity = fade
                            ctx.translateBy(x: x, y: y)
                            ctx.rotate(by: .radians(p.spin * t))
                            ctx.fill(Path(roundedRect: CGRect(origin: CGPoint(x: -p.size.width / 2, y: -p.size.height / 2), size: p.size),
                                          cornerRadius: 1.5), with: .color(p.color))
                        }
                    }
                }
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .onAppear {
            let palette: [Color] = [Theme.primary, Theme.accent, .yellow, .mint, .teal, Theme.success]
            particles = (0..<count).map { _ in
                Particle(angle: .random(in: (-.pi * 0.95)...(-.pi * 0.05)), speed: .random(in: 220...520),
                         spin: .random(in: -9...9), size: CGSize(width: .random(in: 5...9), height: .random(in: 8...14)),
                         color: palette.randomElement()!)
            }
            startDate = Date()
            Task {
                try? await Task.sleep(for: .seconds(duration))
                finished = true
            }
        }
    }
}

/// The "peak" moment after a booking: a bouncing check, a confetti burst and one clear next step.
struct SuccessView: View {
    let title: String
    let message: String
    var detail: String?
    let actionTitle: String
    let action: () -> Void

    @State private var appeared = false

    var body: some View {
        ZStack {
            VStack(spacing: 20) {
                Spacer()
                Image(systemName: "checkmark.circle.fill")
                    .font(.system(size: 88))
                    .foregroundStyle(.white, Color.accentColor)
                    .symbolEffect(.bounce, value: appeared)
                    .scaleEffect(appeared ? 1 : 0.6)
                    .opacity(appeared ? 1 : 0)
                Text(title).displayTitle(.title).multilineTextAlignment(.center)
                Text(message).font(.body).foregroundStyle(.secondary).multilineTextAlignment(.center)
                if let detail {
                    Text(detail).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
                        .frame(maxWidth: .infinity)
                        .card()
                }
                Spacer()
                Button(action: action) { Text(actionTitle).bold().primaryButton() }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.large)
            }
            .padding(24)
            .springy(appeared, Motion.bouncy)
            ConfettiBurst()
        }
        .sensoryFeedback(.success, trigger: appeared)
        .onAppear { appeared = true }
        .accessibilityElement(children: .contain)
    }
}

/// Placeholder rows while a list loads, shaped like the real content.
struct SkeletonList: View {
    var rows = 4

    var body: some View {
        List {
            ForEach(0..<rows, id: \.self) { _ in
                VStack(alignment: .leading, spacing: 8) {
                    Text("Tajweed lesson title").font(.headline)
                    Text("Student name with teacher name").font(.subheadline)
                    Text("Mon 20 Oct, 16:00").font(.caption)
                }
                .padding(.vertical, 4)
            }
        }
        .redacted(reason: .placeholder)
        .accessibilityLabel("Loading")
    }
}

/// Goal-gradient progress: "2 of 3 done" with a bar.
struct StepProgress: View {
    let done: Int
    let total: Int
    var label = "done"

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("\(done) of \(total) \(label)").font(.caption.weight(.semibold))
                Spacer()
                if done == total { Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.accentColor) }
            }
            ProgressView(value: Double(done), total: Double(total))
        }
        .springy(done, Motion.gentle)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(done) of \(total) steps \(label)")
    }
}
