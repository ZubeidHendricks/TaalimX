import LiveKit
import SwiftUI

/// Connects to a class's LiveKit room using a token from POST /api/classes/:id/join.
@MainActor
@Observable
final class ClassroomModel {
    enum Phase: Equatable {
        case joining
        case connected
        case failed(String)
        case ended
    }

    let classId: Int
    let room = Room()
    private(set) var phase: Phase = .joining
    private(set) var info: JoinResponse?
    var micOn = true
    var cameraOn = true

    init(classId: Int) { self.classId = classId }

    func join() async {
        phase = .joining
        do {
            let response: JoinResponse = try await APIClient.shared.post("/api/classes/\(classId)/join")
            info = response
            try await room.connect(url: response.url, token: response.token,
                                   roomOptions: RoomOptions(adaptiveStream: true, dynacast: true))
            // Admin observers join hidden and can't publish
            if response.role != "admin" {
                try await room.localParticipant.setMicrophone(enabled: micOn)
                try await room.localParticipant.setCamera(enabled: cameraOn)
            }
            phase = .connected
        } catch let error as APIError {
            phase = .failed(Self.friendly(error))
        } catch {
            phase = .failed("Couldn't connect to the classroom. Check your connection and try again. (\(error.localizedDescription))")
        }
    }

    func toggleMic() async {
        micOn.toggle()
        do { try await room.localParticipant.setMicrophone(enabled: micOn) } catch { micOn.toggle() }
    }

    func toggleCamera() async {
        cameraOn.toggle()
        do { try await room.localParticipant.setCamera(enabled: cameraOn) } catch { cameraOn.toggle() }
    }

    func flipCamera() async {
        let track = room.localParticipant.localVideoTracks.first(where: { $0.source == .camera })?.track as? LocalVideoTrack
        guard let capturer = track?.capturer as? CameraCapturer else { return }
        _ = try? await capturer.switchCameraPosition()
    }

    func leave() async {
        await room.disconnect()
        phase = .ended
    }

    private static func friendly(_ error: APIError) -> String {
        if error.status == 409, let body = error.body,
           let window = try? JSON.decoder.decode(JoinWindowError.self, from: body), let opensAt = window.opensAt,
           opensAt > Date() {
            return "The classroom opens at \(Format.time(opensAt)) — 15 minutes before the class starts."
        }
        if error.status == 503 { return "Online classrooms aren't available yet. Please try again later." }
        return error.message
    }
}

struct ClassroomView: View {
    let classId: Int
    let title: String

    @Environment(\.dismiss) private var dismiss
    @State private var model: ClassroomModel

    init(classId: Int, title: String) {
        self.classId = classId
        self.title = title
        _model = State(initialValue: ClassroomModel(classId: classId))
    }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            switch model.phase {
            case .joining:
                ProgressView("Joining \(title)…").tint(.white).foregroundStyle(.white)
            case .failed(let message):
                ContentUnavailableView {
                    Label("Can't join yet", systemImage: "video.slash")
                } description: {
                    Text(message)
                } actions: {
                    Button("Try again") { Task { await model.join() } }.buttonStyle(.borderedProminent)
                    Button("Close") { dismiss() }
                }
                .foregroundStyle(.white)
            case .ended:
                Color.clear.onAppear { dismiss() }
            case .connected:
                RoomStage(room: model.room, info: model.info)
                    .overlay(alignment: .bottom) { controls }
            }
        }
        .statusBarHidden(model.phase == .connected)
        .task { await model.join() }
        .onDisappear { Task { await model.room.disconnect() } }
    }

    private var controls: some View {
        HStack(spacing: 18) {
            ControlButton(systemImage: model.micOn ? "mic.fill" : "mic.slash.fill",
                          label: model.micOn ? "Mute microphone" : "Unmute microphone",
                          active: model.micOn) { Task { await model.toggleMic() } }
            ControlButton(systemImage: model.cameraOn ? "video.fill" : "video.slash.fill",
                          label: model.cameraOn ? "Turn camera off" : "Turn camera on",
                          active: model.cameraOn) { Task { await model.toggleCamera() } }
            ControlButton(systemImage: "arrow.triangle.2.circlepath.camera", label: "Switch camera", active: true) {
                Task { await model.flipCamera() }
            }
            .disabled(!model.cameraOn)
            Button {
                Task { await model.leave() }
            } label: {
                Image(systemName: "phone.down.fill")
                    .font(.title2)
                    .frame(width: 60, height: 60)
                    .background(.red, in: Circle())
                    .foregroundStyle(.white)
            }
            .accessibilityLabel("Leave class")
        }
        .padding(.vertical, 14)
        .padding(.horizontal, 20)
        .background(.ultraThinMaterial, in: Capsule())
        .padding(.bottom, 24)
    }
}

private struct ControlButton: View {
    let systemImage: String
    let label: String
    let active: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.title2)
                .frame(width: 56, height: 56)
                .background(active ? Color.white.opacity(0.2) : Color.white, in: Circle())
                .foregroundStyle(active ? .white : .black)
        }
        .accessibilityLabel(label)
    }
}

/// Remote video full-screen with the local preview in a corner.
private struct RoomStage: View {
    @ObservedObject var room: Room
    let info: JoinResponse?

    var body: some View {
        let remotes = Array(room.remoteParticipants.values)
        ZStack(alignment: .topTrailing) {
            if remotes.isEmpty {
                VStack(spacing: 12) {
                    Image(systemName: "person.wave.2").font(.system(size: 48))
                    Text(waitingText).multilineTextAlignment(.center)
                    if let info {
                        Text("\(info.class.subject) · \(Format.time(info.class.startTime))–\(Format.time(info.class.endTime))")
                            .font(.footnote).opacity(0.7)
                    }
                }
                .foregroundStyle(.white)
                .padding()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                VStack(spacing: 2) {
                    ForEach(remotes, id: \.sid) { participant in
                        ParticipantTile(participant: participant)
                    }
                }
                .ignoresSafeArea()
            }

            if info?.role != "admin" {
                ParticipantTile(participant: room.localParticipant, isLocal: true)
                    .frame(width: 112, height: 160)
                    .clipShape(RoundedRectangle(cornerRadius: 14))
                    .overlay(RoundedRectangle(cornerRadius: 14).stroke(.white.opacity(0.5), lineWidth: 1))
                    .padding()
                    .accessibilityLabel("Your camera preview")
            }
        }
    }

    private var waitingText: String {
        guard let info else { return "Waiting for others to join…" }
        return info.role == "teacher"
            ? "Waiting for \(info.class.studentName) to join…"
            : "Waiting for \(info.class.teacherName) to join…"
    }
}

private struct ParticipantTile: View {
    @ObservedObject var participant: Participant
    var isLocal = false

    var body: some View {
        ZStack(alignment: .bottomLeading) {
            Color(white: 0.12)
            if let track = videoTrack {
                SwiftUIVideoView(track, layoutMode: isLocal ? .fill : .fit, mirrorMode: isLocal ? .mirror : .off)
            } else {
                Avatar(name: participant.name ?? "?", size: isLocal ? 44 : 96)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            if !isLocal {
                HStack(spacing: 6) {
                    if !participant.isMicrophoneEnabled() { Image(systemName: "mic.slash.fill") }
                    Text(participant.name ?? "Participant")
                }
                .font(.footnote.weight(.semibold))
                .padding(.horizontal, 10).padding(.vertical, 5)
                .background(.black.opacity(0.5), in: Capsule())
                .foregroundStyle(.white)
                .padding(12)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel(isLocal ? "You" : (participant.name ?? "Participant"))
    }

    private var videoTrack: VideoTrack? {
        if isLocal {
            return participant.videoTracks.first(where: { $0.source == .camera && !$0.isMuted })?.track as? VideoTrack
        }
        return participant.firstCameraVideoTrack
    }
}
