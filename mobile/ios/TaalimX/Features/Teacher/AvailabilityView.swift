import SwiftUI

/// Weekly teaching hours (wall-clock times in the teacher's timezone) and time off.
struct AvailabilityView: View {
    private struct DayWindow: Identifiable, Equatable {
        let id = UUID()
        var start: Int
        var end: Int
    }

    @State private var days: [Int: [DayWindow]] = [:]
    @State private var original: [Int: [DayWindow]] = [:]
    @State private var timeOff: [TimeOff] = []
    @State private var usingDefault = false
    @State private var isLoading = true
    @State private var isSaving = false
    @State private var message: (text: String, kind: Banner.Kind)?
    @State private var showTimeOff = false
    @State private var savedCount = 0
    @State private var zone = TimeZone.current.identifier
    @State private var originalZone = TimeZone.current.identifier

    private var isDirty: Bool { flatten(days) != flatten(original) || zone != originalZone }

    var body: some View {
        Form {
            if let message { Section { Banner(text: message.text, kind: message.kind) } }
            if usingDefault && !isLoading {
                Section {
                    Banner(text: "You haven't set your hours yet, so parents can book you 08:00–20:00 every day. Set the times that suit you.", kind: .info)
                }
            }

            Section {
                NavigationLink {
                    TimeZonePicker(selection: $zone)
                } label: {
                    LabeledContent("Timezone", value: LocalTime.zoneLabel(zone))
                }
            } footer: {
                if zone != TimeZone.current.identifier {
                    Text("Your phone is set to \(LocalTime.zoneLabel(TimeZone.current.identifier)).")
                }
            }

            Section {
                ForEach(LocalTime.mondayFirst, id: \.self) { weekday in dayRows(weekday) }
            } header: {
                Text("Weekly hours")
            } footer: {
                Text("Times are in \(LocalTime.zoneLabel(zone)). Parents see them in their own timezone. Changing your hours doesn't affect lessons already booked.")
            }
            .redacted(reason: isLoading ? .placeholder : [])

            if !(days[1] ?? []).isEmpty {
                Section {
                    Button { copyMondayToWeekdays() } label: {
                        Label("Copy Monday's hours to Tuesday–Friday", systemImage: "doc.on.doc")
                    }
                }
            }

            Section {
                if timeOff.isEmpty {
                    Text("No time off planned.").foregroundStyle(.secondary)
                }
                ForEach(timeOff) { item in
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\(LocalTime.dateTime(item.startsAt)) – \(LocalTime.dateTime(item.endsAt))").font(.subheadline)
                        if let reason = item.reason, !reason.isEmpty {
                            Text(reason).font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    .swipeActions { Button("Remove", role: .destructive) { Task { await removeTimeOff(item) } } }
                }
                Button { showTimeOff = true } label: { Label("Add time off", systemImage: "airplane.departure") }
            } header: {
                Text("Time off")
            } footer: {
                Text("Parents can't book you during time off.")
            }
        }
        .navigationTitle("Teaching hours")
        .springy(flatten(days), Motion.snappy)
        .safeAreaInset(edge: .bottom) {
            if isDirty {
                Button { Task { await save() } } label: {
                    if isSaving { ProgressView().primaryButton() } else { Text("Save hours").bold().primaryButton() }
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(isSaving)
                .padding()
                .background(.bar)
                .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .springy(isDirty, Motion.gentle)
        .sensoryFeedback(.success, trigger: savedCount)
        .task { await load() }
        .sheet(isPresented: $showTimeOff) {
            NavigationStack {
                TimeOffForm { added in
                    showTimeOff = false
                    if let added {
                        timeOff.append(added)
                        timeOff.sort { $0.startsAt < $1.startsAt }
                        message = ("Time off added.", .success)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func dayRows(_ weekday: Int) -> some View {
        let windows = days[weekday] ?? []
        Toggle(LocalTime.weekdayNames[weekday], isOn: Binding(
            get: { !windows.isEmpty },
            set: { on in days[weekday] = on ? [DayWindow(start: 15 * 60, end: 19 * 60)] : [] }
        ))
        .font(.body.weight(.medium))
        ForEach(windows) { window in
            HStack {
                timePicker("From", minutes: binding(weekday, window.id, \.start))
                Text("–").foregroundStyle(.secondary)
                timePicker("To", minutes: binding(weekday, window.id, \.end))
                Spacer()
                if windows.count > 1 {
                    Button { days[weekday]?.removeAll { $0.id == window.id } } label: {
                        Image(systemName: "minus.circle.fill").foregroundStyle(.red)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Remove these hours")
                }
            }
            .padding(.leading, 12)
            .transition(.move(edge: .top).combined(with: .opacity))
            if window.end <= window.start {
                Text("End time must be after the start time").font(.caption).foregroundStyle(.red).padding(.leading, 12)
            }
        }
        if !windows.isEmpty {
            Button {
                let last = windows.last!.end
                let start = min(last + 60, 22 * 60)
                days[weekday, default: []].append(DayWindow(start: start, end: min(start + 120, 23 * 60 + 45)))
            } label: {
                Label("Add more hours", systemImage: "plus").font(.footnote)
            }
            .padding(.leading, 12)
        }
    }

    private func timePicker(_ label: String, minutes: Binding<Int>) -> some View {
        DatePicker(label, selection: Binding(
            get: { LocalTime.referenceDate(minutes: minutes.wrappedValue) },
            set: { minutes.wrappedValue = (LocalTime.minutes(of: $0) / 5) * 5 }
        ), displayedComponents: .hourAndMinute)
        .labelsHidden()
        .environment(\.timeZone, LocalTime.zone)
        .accessibilityLabel("\(label) time, \(LocalTime.zoneLabel(zone))")
    }

    private func binding(_ weekday: Int, _ id: UUID, _ keyPath: WritableKeyPath<DayWindow, Int>) -> Binding<Int> {
        Binding(
            get: { days[weekday]?.first { $0.id == id }?[keyPath: keyPath] ?? 0 },
            set: { value in
                guard let index = days[weekday]?.firstIndex(where: { $0.id == id }) else { return }
                days[weekday]![index][keyPath: keyPath] = value
            }
        )
    }

    private func flatten(_ days: [Int: [DayWindow]]) -> [WeeklyWindow] {
        days.keys.sorted().flatMap { day in
            (days[day] ?? []).sorted { $0.start < $1.start }.map {
                WeeklyWindow(weekday: day, start: LocalTime.hhmm($0.start), end: LocalTime.hhmm($0.end))
            }
        }
    }

    private func copyMondayToWeekdays() {
        let monday = days[1] ?? []
        for day in 2...5 { days[day] = monday.map { DayWindow(start: $0.start, end: $0.end) } }
    }

    private func apply(_ availability: TeacherAvailability) {
        var grouped: [Int: [DayWindow]] = [:]
        // A teacher on platform defaults starts with an empty editor rather than 7 identical days
        if !availability.usingDefault {
            for w in availability.windows {
                grouped[w.weekday, default: []].append(DayWindow(start: LocalTime.minutes(w.start), end: LocalTime.minutes(w.end)))
            }
        }
        days = grouped
        original = grouped
        usingDefault = availability.usingDefault
        // Until hours are set, default to the phone's timezone
        let saved = availability.usingDefault ? nil : availability.timezone.flatMap { TimeZone(identifier: $0)?.identifier }
        zone = saved ?? TimeZone.current.identifier
        originalZone = zone
        timeOff = availability.timeOff ?? []
    }

    private func load() async {
        defer { isLoading = false }
        do {
            apply(try await APIClient.shared.get("/api/teachers/availability"))
        } catch {
            message = (error.localizedDescription, .error)
        }
    }

    private func save() async {
        let windows = flatten(days)
        if windows.contains(where: { LocalTime.minutes($0.end) <= LocalTime.minutes($0.start) }) {
            message = ("Each block of hours needs an end time after its start time.", .error)
            return
        }
        isSaving = true
        defer { isSaving = false }
        do {
            let saved: TeacherAvailability = try await APIClient.shared.put(
                "/api/teachers/availability", body: WeeklyAvailabilityUpdate(windows: windows, timezone: zone)
            )
            apply(saved)
            message = ("Hours saved. Parents now see these times.", .success)
            savedCount += 1
        } catch {
            message = (error.localizedDescription, .error)
        }
    }

    private func removeTimeOff(_ item: TimeOff) async {
        do {
            let _: EmptyResponse = try await APIClient.shared.delete("/api/teachers/time-off/\(item.id)")
            timeOff.removeAll { $0.id == item.id }
        } catch {
            message = (error.localizedDescription, .error)
        }
    }
}

private struct TimeOffForm: View {
    let onDone: (TimeOff?) -> Void

    @State private var start = LocalTime.calendar.startOfDay(for: Date().addingTimeInterval(86400))
    @State private var end = LocalTime.calendar.startOfDay(for: Date().addingTimeInterval(2 * 86400))
    @State private var reason = ""
    @State private var error: String?
    @State private var clashes: [BookedClassClash] = []
    @State private var isSaving = false

    var body: some View {
        Form {
            if let error {
                Section {
                    Banner(text: error)
                    ForEach(clashes, id: \.self) { clash in
                        Label("\(clash.subject ?? "Class") · \(LocalTime.dateTime(clash.startTime))", systemImage: "calendar")
                            .font(.footnote)
                    }
                }
            }
            Section {
                DatePicker("From", selection: $start, in: Date()..., displayedComponents: [.date, .hourAndMinute])
                DatePicker("Until", selection: $end, in: start..., displayedComponents: [.date, .hourAndMinute])
                TextField("Reason (optional, e.g. Umrah)", text: $reason)
            } footer: {
                Text("Times are in your timezone (\(LocalTime.zoneAbbreviation)). Cancel any lessons in this period first so parents are told.")
            }
            .environment(\.timeZone, LocalTime.zone)
        }
        .navigationTitle("Time off")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Cancel") { onDone(nil) } }
            ToolbarItem(placement: .confirmationAction) {
                Button("Add") { Task { await save() } }.disabled(end <= start || isSaving)
            }
        }
    }

    private func save() async {
        isSaving = true
        defer { isSaving = false }
        do {
            let created: TimeOff = try await APIClient.shared.post("/api/teachers/time-off", body: TimeOffRequest(
                startsAt: start, endsAt: end, reason: reason.isEmpty ? nil : reason
            ))
            onDone(created)
        } catch let apiError as APIError where apiError.code == "CLASSES_BOOKED" {
            error = apiError.message
            clashes = apiError.body.flatMap { try? JSON.decoder.decode(ClassesBookedError.self, from: $0) }?.classes ?? []
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// Searchable list of IANA timezones.
private struct TimeZonePicker: View {
    @Binding var selection: String
    @Environment(\.dismiss) private var dismiss
    @State private var search = ""

    private static let all = TimeZone.knownTimeZoneIdentifiers.sorted()

    private var results: [String] {
        let term = search.trimmingCharacters(in: .whitespaces)
        guard !term.isEmpty else { return Self.all }
        return Self.all.filter {
            $0.replacingOccurrences(of: "_", with: " ").localizedCaseInsensitiveContains(term)
                || LocalTime.abbreviation(for: TimeZone(identifier: $0)!).localizedCaseInsensitiveContains(term)
        }
    }

    var body: some View {
        List {
            if search.isEmpty, TimeZone.current.identifier != selection {
                Section("This phone") { row(TimeZone.current.identifier) }
            }
            Section { ForEach(results, id: \.self) { row($0) } }
        }
        .searchable(text: $search, prompt: "City or region")
        .navigationTitle("Timezone")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func row(_ id: String) -> some View {
        Button {
            selection = id
            dismiss()
        } label: {
            HStack {
                VStack(alignment: .leading) {
                    Text(id.replacingOccurrences(of: "_", with: " ")).foregroundStyle(.primary)
                    Text(LocalTime.abbreviation(for: TimeZone(identifier: id)!)).font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                if id == selection { Image(systemName: "checkmark").foregroundStyle(Color.accentColor) }
            }
        }
    }
}
