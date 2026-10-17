package za.co.taalimx.app.ui.parent

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import za.co.taalimx.app.ui.common.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import za.co.taalimx.app.data.model.Series
import za.co.taalimx.app.ui.common.EmptyBox
import za.co.taalimx.app.ui.common.ErrorBox
import za.co.taalimx.app.ui.common.InlineError
import za.co.taalimx.app.ui.common.LocalAppContainer
import za.co.taalimx.app.ui.common.PrimaryButton
import za.co.taalimx.app.ui.common.SkeletonList
import za.co.taalimx.app.ui.common.StatusBadge
import za.co.taalimx.app.ui.common.gentleSpring
import za.co.taalimx.app.ui.common.rememberHaptics
import za.co.taalimx.app.util.WEEKDAY_NAMES
import za.co.taalimx.app.util.formatWeekly
import za.co.taalimx.app.util.zoneShortName
import za.co.taalimx.app.util.formatDateTime

/** Parent's weekly series: pause (no new lessons added), resume, or stop (future lessons cancelled). */
@Composable
fun WeeklyLessonsScreen(onFindTeacher: () -> Unit) {
    val repo = LocalAppContainer.current.repository
    val scope = rememberCoroutineScope()
    val haptics = rememberHaptics()
    var list by remember { mutableStateOf<List<Series>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var actionError by remember { mutableStateOf<String?>(null) }
    var busyId by remember { mutableStateOf<Int?>(null) }
    var stopping by remember { mutableStateOf<Series?>(null) }
    var attempt by remember { mutableStateOf(0) }

    LaunchedEffect(attempt) {
        error = null
        repo.weeklyLessons().onSuccess { list = it }.onFailure { error = it.message }
    }

    fun act(series: Series, block: suspend () -> Result<*>) {
        busyId = series.id
        actionError = null
        scope.launch {
            block().onSuccess {
                haptics.confirm()
                repo.weeklyLessons().onSuccess { list = it }
            }.onFailure { actionError = it.message }
            busyId = null
        }
    }

    val items = list
    when {
        error != null && items == null -> ErrorBox(error!!, onRetry = { attempt++ })
        items == null -> SkeletonList(3)
        items.isEmpty() -> EmptyBox(
            "No weekly lessons yet",
            "When you book, switch on \"Repeat weekly\" to keep the same time every week.",
        ) { PrimaryButton("Find a teacher", onClick = onFindTeacher) }
        else -> LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Text("Weekly lessons", style = MaterialTheme.typography.headlineSmall)
                Text("Times are in your timezone (${zoneShortName()}). Each lesson is charged to your card after it happens.",
                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                InlineError(actionError)
            }
            items(items, key = { it.id }) { s ->
                Card(Modifier.fillMaxWidth().animateItem(placementSpec = gentleSpring()).animateContentSize(gentleSpring())) {
                    Column(Modifier.padding(16.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("${s.subject} · ${s.studentName.orEmpty()}", style = MaterialTheme.typography.titleMedium,
                                modifier = Modifier.weight(1f))
                            StatusBadge(s.status)
                        }
                        Text(
                            // weekday/start_time_local are the teacher's; show the real lesson instant in device time
                            "${formatWeekly(s.nextClassAt ?: s.anchorStart)
                                ?: "${WEEKDAY_NAMES.getOrElse(s.weekday) { "" }}s at ${s.startTimeLocal.orEmpty()}"} with ${s.teacherName.orEmpty()}",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        if (s.status != "cancelled") {
                            Text(
                                s.nextClassAt?.let { "Next: ${formatDateTime(it)} · ${s.upcomingCount ?: 0} booked" }
                                    ?: "No upcoming lessons booked",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Spacer(Modifier.height(8.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                val busy = busyId == s.id
                                if (s.status == "active") {
                                    OutlinedButton(enabled = !busy, onClick = { act(s) { repo.pauseWeekly(s.id, true) } }) { Text("Pause") }
                                } else {
                                    OutlinedButton(enabled = !busy, onClick = { act(s) { repo.pauseWeekly(s.id, false) } }) { Text("Resume") }
                                }
                                TextButton(enabled = !busy, onClick = { stopping = s }) {
                                    Text("Stop", color = MaterialTheme.colorScheme.error)
                                }
                            }
                            if (s.status == "paused") {
                                Text("Paused: lessons already booked still go ahead.", style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                }
            }
        }
    }

    stopping?.let { s ->
        AlertDialog(
            onDismissRequest = { stopping = null },
            title = { Text("Stop weekly ${s.subject}?") },
            text = { Text("All upcoming lessons in this series will be cancelled and ${s.teacherName ?: "the teacher"} will be told.") },
            confirmButton = {
                TextButton(onClick = {
                    stopping = null
                    act(s) { repo.stopWeekly(s.id) }
                }) { Text("Stop lessons", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { stopping = null }) { Text("Keep") } },
        )
    }
}
