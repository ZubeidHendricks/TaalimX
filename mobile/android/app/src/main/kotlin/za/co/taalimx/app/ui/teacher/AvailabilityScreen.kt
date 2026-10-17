package za.co.taalimx.app.ui.teacher

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.AlertDialog
import za.co.taalimx.app.ui.common.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DateRangePicker
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDateRangePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import za.co.taalimx.app.data.api.ApiException
import za.co.taalimx.app.data.model.TimeOff
import za.co.taalimx.app.data.model.TimeOffRequest
import za.co.taalimx.app.data.model.WeeklyWindow
import za.co.taalimx.app.ui.common.ErrorBox
import za.co.taalimx.app.ui.common.InlineError
import za.co.taalimx.app.ui.common.LocalAppContainer
import za.co.taalimx.app.ui.common.PrimaryButton
import za.co.taalimx.app.ui.common.SkeletonList
import za.co.taalimx.app.ui.common.StepProgress
import za.co.taalimx.app.ui.common.gentleSpring
import za.co.taalimx.app.ui.common.rememberHaptics
import za.co.taalimx.app.util.formatShortDate
import za.co.taalimx.app.util.zoneLabel
import za.co.taalimx.app.util.zoneShortName
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset

/** Mon..Sun, mapped to the API's weekday (0 = Sunday). */
private val DAYS = listOf(1 to "Monday", 2 to "Tuesday", 3 to "Wednesday", 4 to "Thursday", 5 to "Friday", 6 to "Saturday", 0 to "Sunday")

private data class Window(val start: String, val end: String)

/** The zone the hours being edited are in (the teacher's timezone). */
private val LocalHoursZone = staticCompositionLocalOf<ZoneId> { ZoneId.systemDefault() }

private fun zoneOrDevice(id: String?): ZoneId =
    id?.let { runCatching { ZoneId.of(it) }.getOrNull() } ?: ZoneId.systemDefault()

@Composable
fun AvailabilityScreen() {
    val repo = LocalAppContainer.current.repository
    val scope = rememberCoroutineScope()
    val haptics = rememberHaptics()
    val week = remember { DAYS.associate { it.first to mutableStateListOf<Window>() } }
    val timeOff = remember { mutableStateListOf<TimeOff>() }
    var loaded by remember { mutableStateOf(false) }
    var usingDefault by remember { mutableStateOf(false) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var attempt by remember { mutableStateOf(0) }
    var saving by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var addingTimeOff by remember { mutableStateOf(false) }
    // Hours are wall-clock times in the teacher's timezone; new teachers start from the device zone
    var zone by remember { mutableStateOf(ZoneId.systemDefault()) }
    var pickingZone by remember { mutableStateOf(false) }

    LaunchedEffect(attempt) {
        loadError = null
        repo.teacherAvailability().onSuccess { a ->
            week.values.forEach { it.clear() }
            // Platform defaults aren't the teacher's own hours: start them from a blank week
            if (!a.usingDefault) a.windows.forEach { w -> week[w.weekday]?.add(Window(w.start, w.end)) }
            usingDefault = a.usingDefault
            zone = zoneOrDevice(a.timezone)
            timeOff.clear()
            timeOff.addAll(a.timeOff)
            loaded = true
        }.onFailure { loadError = it.message }
    }
    if (!loaded) {
        if (loadError != null) ErrorBox(loadError!!, onRetry = { attempt++ }) else SkeletonList(5)
        return
    }

    CompositionLocalProvider(LocalHoursZone provides zone) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        Text("Your teaching hours", style = MaterialTheme.typography.headlineSmall)
        Text(
            "Set in your timezone. Parents can only book inside these hours and see them in their own time.",
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(8.dp))
        OutlinedButton(onClick = { pickingZone = true }, modifier = Modifier.fillMaxWidth()) {
            Text("Timezone: ${zoneLabel(zone.id)}")
        }
        if (zone != ZoneId.systemDefault()) {
            Text(
                "Your phone is on ${zoneLabel(ZoneId.systemDefault().id)}.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (usingDefault) {
            Spacer(Modifier.height(8.dp))
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer)) {
                Text(
                    "You haven't set your hours yet, so parents currently see 08:00–20:00 every day.",
                    Modifier.padding(12.dp), style = MaterialTheme.typography.bodyMedium,
                )
            }
        }
        Spacer(Modifier.height(12.dp))
        DAYS.forEach { (weekday, name) ->
            DayEditor(name, week.getValue(weekday)) { haptics.tick() }
            HorizontalDivider()
        }
        InlineError(error)
        AnimatedVisibility(message != null, enter = fadeIn() + expandVertically(gentleSpring()), exit = fadeOut()) {
            Text(message.orEmpty(), color = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(vertical = 4.dp))
        }
        Spacer(Modifier.height(16.dp))
        PrimaryButton("Save hours", loading = saving, onClick = {
            saving = true
            error = null
            message = null
            val windows = week.flatMap { (day, list) -> list.map { WeeklyWindow(day, it.start, it.end) } }
            scope.launch {
                repo.saveTeacherAvailability(windows, zone.id).onSuccess {
                    usingDefault = it.usingDefault
                    zone = zoneOrDevice(it.timezone ?: zone.id)
                    haptics.confirm()
                    message = "Saved. Parents now see these times."
                }.onFailure {
                    haptics.reject()
                    error = it.message
                }
                saving = false
            }
        })

        Spacer(Modifier.height(32.dp))
        Text("Time off", style = MaterialTheme.typography.titleLarge)
        Text("Block out holidays or days you can't teach.", style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(8.dp))
        Column(Modifier.animateContentSize(gentleSpring())) {
            if (timeOff.isEmpty()) {
                Text("No time off planned.", color = MaterialTheme.colorScheme.outline)
            }
            timeOff.forEach { t ->
                Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(timeOffLabel(t, zone), style = MaterialTheme.typography.bodyLarge)
                        t.reason?.takeIf { it.isNotBlank() }?.let {
                            Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    IconButton(onClick = {
                        scope.launch { repo.removeTimeOff(t.id).onSuccess { timeOff.remove(t) } }
                    }) { Icon(Icons.Outlined.Close, contentDescription = "Remove time off") }
                }
            }
        }
        OutlinedButton(onClick = { addingTimeOff = true }, modifier = Modifier.fillMaxWidth()) {
            Icon(Icons.Outlined.Add, contentDescription = null)
            Spacer(Modifier.width(8.dp))
            Text("Add time off")
        }
        Spacer(Modifier.height(24.dp))
    }
    }

    if (pickingZone) {
        TimezonePickerDialog(
            current = zone,
            onDismiss = { pickingZone = false },
            onPick = { zone = it; pickingZone = false; haptics.tick() },
        )
    }

    if (addingTimeOff) {
        TimeOffDialog(
            zone = zone,
            onDismiss = { addingTimeOff = false },
            onAdded = {
                timeOff.add(it)
                timeOff.sortBy { t -> t.startsAt }
                haptics.confirm()
                addingTimeOff = false
            },
        )
    }
}

@Composable
private fun DayEditor(name: String, windows: SnapshotStateList<Window>, onToggle: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(vertical = 8.dp).animateContentSize(gentleSpring())) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(name, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            Switch(checked = windows.isNotEmpty(), onCheckedChange = { on ->
                onToggle()
                if (on) windows.add(Window("15:00", "19:00")) else windows.clear()
            })
        }
        windows.forEachIndexed { i, w ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TimeButton(w.start, Modifier.weight(1f)) { windows[i] = w.copy(start = it) }
                Text("to")
                TimeButton(w.end, Modifier.weight(1f)) { windows[i] = w.copy(end = it) }
                IconButton(onClick = { windows.removeAt(i) }) { Icon(Icons.Outlined.Close, contentDescription = "Remove hours") }
            }
            if (w.end <= w.start) {
                Text("End must be after start", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
            }
        }
        AnimatedVisibility(windows.isNotEmpty(), enter = fadeIn() + expandVertically(gentleSpring()), exit = fadeOut() + shrinkVertically()) {
            TextButton(onClick = {
                val last = windows.lastOrNull()?.end ?: "15:00"
                windows.add(Window(last, minOf(addHours(last, 2), "24:00")))
            }) { Text("Add another time") }
        }
    }
}

private fun addHours(hhmm: String, h: Int): String {
    val (hh, mm) = hhmm.split(":").map { it.toInt() }
    val total = (hh * 60 + mm + h * 60).coerceAtMost(24 * 60)
    return "%02d:%02d".format(total / 60, total % 60)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TimeButton(value: String, modifier: Modifier = Modifier, onPicked: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    OutlinedButton(onClick = { open = true }, modifier = modifier) { Text(value) }
    if (open) {
        val (h, m) = value.split(":").map { it.toInt() }
        val state = rememberTimePickerState(initialHour = h % 24, initialMinute = m, is24Hour = true)
        AlertDialog(
            onDismissRequest = { open = false },
            title = { Text("Time (${zoneShortName(LocalHoursZone.current)})") },
            text = { TimePicker(state) },
            confirmButton = {
                TextButton(onClick = {
                    // Round to 15 minutes: lessons start on the quarter hour
                    val minute = (state.minute / 15) * 15
                    onPicked("%02d:%02d".format(state.hour, minute))
                    open = false
                }) { Text("OK") }
            },
            dismissButton = { TextButton(onClick = { open = false }) { Text("Cancel") } },
        )
    }
}

private fun timeOffLabel(t: TimeOff, zone: ZoneId): String {
    val start = runCatching { Instant.parse(t.startsAt) }.getOrNull()
    val end = runCatching { Instant.parse(t.endsAt) }.getOrNull()
    if (start == null || end == null) return "Time off"
    val first = start.atZone(zone).toLocalDate()
    // ends_at is exclusive (midnight after the last day)
    val last = end.minusSeconds(1).atZone(zone).toLocalDate()
    return if (first == last) formatShortDate(first) else "${formatShortDate(first)} – ${formatShortDate(last)}"
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TimeOffDialog(zone: ZoneId, onDismiss: () -> Unit, onAdded: (TimeOff) -> Unit) {
    val repo = LocalAppContainer.current.repository
    val scope = rememberCoroutineScope()
    val today = LocalDate.now(zone)
    val state = rememberDateRangePickerState(selectableDates = object : SelectableDates {
        override fun isSelectableDate(utcTimeMillis: Long) =
            !Instant.ofEpochMilli(utcTimeMillis).atZone(ZoneOffset.UTC).toLocalDate().isBefore(today)
    })
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    DatePickerDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            TextButton(enabled = state.selectedStartDateMillis != null && !busy, onClick = {
                val first = Instant.ofEpochMilli(state.selectedStartDateMillis!!).atZone(ZoneOffset.UTC).toLocalDate()
                val last = state.selectedEndDateMillis?.let { Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate() } ?: first
                busy = true
                error = null
                scope.launch {
                    repo.addTimeOff(
                        TimeOffRequest(
                            startsAt = first.atStartOfDay(zone).toInstant().toString(),
                            endsAt = last.plusDays(1).atStartOfDay(zone).toInstant().toString(),
                        )
                    ).onSuccess(onAdded).onFailure { e ->
                        error = if ((e as? ApiException)?.code == "CLASSES_BOOKED") {
                            "${e.message} Open Classes to cancel them."
                        } else e.message
                    }
                    busy = false
                }
            }) { Text(if (busy) "Saving…" else "Add") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    ) {
        Column {
            DateRangePicker(state, modifier = Modifier.weight(1f, fill = false), title = {
                Text("Days off (${zoneShortName(zone)})", Modifier.padding(start = 24.dp, top = 16.dp))
            })
            InlineError(error?.let { it })
        }
    }
}

/** Searchable list of IANA zones; the device zone is listed first. */
@Composable
private fun TimezonePickerDialog(current: ZoneId, onDismiss: () -> Unit, onPick: (ZoneId) -> Unit) {
    var query by remember { mutableStateOf("") }
    val all = remember {
        val device = ZoneId.systemDefault().id
        listOf(device) + ZoneId.getAvailableZoneIds()
            .filter { it.contains('/') && !it.startsWith("Etc/") && !it.startsWith("SystemV/") && it != device }
            .sorted()
    }
    val shown = remember(query) {
        val q = query.trim().replace(' ', '_')
        if (q.isEmpty()) all else all.filter { it.contains(q, ignoreCase = true) }
    }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Your timezone") },
        text = {
            Column {
                OutlinedTextField(
                    value = query, onValueChange = { query = it }, singleLine = true,
                    placeholder = { Text("Search a city, e.g. Cairo") }, modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(8.dp))
                LazyColumn(Modifier.heightIn(max = 360.dp)) {
                    items(shown, key = { it }) { id ->
                        ListItem(
                            headlineContent = { Text(zoneLabel(id)) },
                            supportingContent = { Text(id, style = MaterialTheme.typography.bodySmall) },
                            trailingContent = { if (id == current.id) Text("Selected", color = MaterialTheme.colorScheme.primary) },
                            modifier = Modifier.fillMaxWidth().clickable { onPick(ZoneId.of(id)) },
                        )
                    }
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

// ---------- Teacher setup progress ("2 of 3 done") ----------

@Composable
fun TeacherSetupCard(onHours: () -> Unit, onPayouts: () -> Unit) {
    val repo = LocalAppContainer.current.repository
    var steps by remember { mutableStateOf<List<Triple<String, Boolean, (() -> Unit)?>>?>(null) }
    LaunchedEffect(Unit) {
        val hours = repo.teacherAvailability().getOrNull()?.usingDefault == false
        val price = repo.teacherOwnProfile().getOrNull()?.lessonPrice != null
        val bank = repo.payoutDetails().getOrNull()?.let { it.bankName != null || it.stripePayoutsEnabled == true } == true
        steps = listOf(
            Triple("Set your teaching hours", hours, onHours),
            Triple("Add bank details for payouts", bank, onPayouts),
            Triple("Set your lesson price (on the website)", price, null),
        )
    }
    val list = steps ?: return
    val done = list.count { it.second }
    AnimatedVisibility(done < list.size, enter = fadeIn() + expandVertically(gentleSpring()), exit = fadeOut() + shrinkVertically()) {
        Card(Modifier.fillMaxWidth().padding(bottom = 16.dp)) {
            Column(Modifier.padding(16.dp)) {
                StepProgress(done, list.size, "Get ready to teach")
                Spacer(Modifier.height(8.dp))
                list.forEach { (label, ok, action) ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(if (ok) "✓" else "○", color = if (ok) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline,
                            modifier = Modifier.width(24.dp))
                        Text(label, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f),
                            color = if (ok) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface)
                        if (!ok && action != null) TextButton(onClick = action) { Text("Do it") }
                    }
                }
            }
        }
    }
}
