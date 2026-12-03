package za.co.taalimx.app.ui.parent

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Switch
import za.co.taalimx.app.data.model.Slot
import za.co.taalimx.app.ui.common.ShimmerBlock
import za.co.taalimx.app.ui.common.SkeletonList
import za.co.taalimx.app.ui.common.SuccessScreen
import za.co.taalimx.app.ui.common.gentleSpring
import za.co.taalimx.app.ui.common.rememberHaptics
import za.co.taalimx.app.util.formatDateTime
import androidx.compose.animation.animateContentSize
import za.co.taalimx.app.util.formatShortDate
import za.co.taalimx.app.util.parseInstant
import za.co.taalimx.app.util.today
import za.co.taalimx.app.util.zoneShortName
import za.co.taalimx.app.util.formatWeekly
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CreditCard
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Star
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import za.co.taalimx.app.ui.common.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.launch
import za.co.taalimx.app.data.model.CheckoutDescriptor
import za.co.taalimx.app.data.model.ClassItem
import za.co.taalimx.app.data.model.Outstanding
import za.co.taalimx.app.ui.common.EmptyBox
import za.co.taalimx.app.ui.common.ErrorBox
import za.co.taalimx.app.ui.common.InlineError
import za.co.taalimx.app.ui.common.LoadState
import za.co.taalimx.app.ui.common.LoadStateContent
import za.co.taalimx.app.ui.common.LoadingBox
import za.co.taalimx.app.ui.common.LocalAppContainer
import za.co.taalimx.app.ui.common.PrimaryButton
import za.co.taalimx.app.ui.common.StatusBadge
import za.co.taalimx.app.ui.payment.ProviderPickerDialog
import za.co.taalimx.app.util.formatDate
import za.co.taalimx.app.util.formatDateTime
import za.co.taalimx.app.util.formatTime
import za.co.taalimx.app.util.formatMoney
import za.co.taalimx.app.util.isInJoinWindow
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

@Composable
fun ScreenTitle(text: String, modifier: Modifier = Modifier) {
    Text(text, style = MaterialTheme.typography.headlineMedium, modifier = modifier.semantics { heading() })
}

// ---------- Teachers ----------

@Composable
fun TeachersScreen(onTeacher: (Int) -> Unit) {
    val container = LocalAppContainer.current
    val vm: TeachersViewModel = viewModel { TeachersViewModel(container.repository) }
    val state by vm.state.collectAsState()
    val query by vm.query.collectAsState()

    Column(Modifier.fillMaxSize()) {
        Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp)) {
            ScreenTitle("Find a teacher")
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = query,
                onValueChange = { vm.query.value = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                placeholder = { Text("Search by name") },
                leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) },
                keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = androidx.compose.foundation.text.KeyboardActions(onSearch = { vm.search() }),
            )
        }
        LoadStateContent(state, onRetry = { vm.search() }) { teachers ->
            if (teachers.isEmpty()) {
                EmptyBox("No teachers found", "Try a different name.")
            } else {
                LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    items(teachers, key = { it.id }) { t ->
                        Card(
                            Modifier.fillMaxWidth().clickable(role = Role.Button, onClickLabel = "View ${t.fullName}") { onTeacher(t.id) },
                        ) {
                            Column(Modifier.padding(16.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(t.fullName, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                                    Text(formatMoney(t.price, t.currency), style = MaterialTheme.typography.titleMedium,
                                        color = MaterialTheme.colorScheme.primary)
                                }
                                Text("per ${t.durationMinutes ?: 60}-minute lesson", style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                                if (!t.subjects.isNullOrEmpty()) {
                                    Spacer(Modifier.height(6.dp))
                                    Text(t.subjects.joinToString(" · "), style = MaterialTheme.typography.bodyMedium)
                                }
                                if (!t.bio.isNullOrBlank()) {
                                    Spacer(Modifier.height(6.dp))
                                    Text(t.bio, style = MaterialTheme.typography.bodyMedium, maxLines = 2,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                Spacer(Modifier.height(6.dp))
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Outlined.Star, contentDescription = null, Modifier.height(16.dp),
                                        tint = MaterialTheme.colorScheme.secondary)
                                    Spacer(Modifier.width(4.dp))
                                    Text("${"%.1f".format(t.rating ?: 0.0)} · ${t.totalClasses ?: 0} lessons taught",
                                        style = MaterialTheme.typography.bodySmall)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun TeacherDetailScreen(teacherId: Int, onBook: (Int) -> Unit) {
    val container = LocalAppContainer.current
    val vm: TeacherDetailViewModel = viewModel(key = "teacher-$teacherId") {
        TeacherDetailViewModel(container.repository, teacherId)
    }
    val state by vm.state.collectAsState()
    LoadStateContent(state, onRetry = { vm.load() }) { t ->
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
            ScreenTitle(t.fullName)
            Text("${formatMoney(t.price, t.currency)} per ${t.durationMinutes ?: 60}-minute lesson",
                style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
            Spacer(Modifier.height(12.dp))
            if (!t.bio.isNullOrBlank()) Text(t.bio, style = MaterialTheme.typography.bodyLarge)
            if (!t.subjects.isNullOrEmpty()) {
                Spacer(Modifier.height(16.dp))
                Text("Teaches", style = MaterialTheme.typography.titleMedium)
                Text(t.subjects.joinToString(" · "))
            }
            if (!t.qualifications.isNullOrEmpty()) {
                Spacer(Modifier.height(16.dp))
                Text("Qualifications", style = MaterialTheme.typography.titleMedium)
                t.qualifications.forEach { q ->
                    Text("${q.qualification ?: ""} — ${q.institution ?: ""}${q.yearCompleted?.let { " ($it)" } ?: ""}")
                }
            }
            Spacer(Modifier.height(8.dp))
            Text("${t.totalClasses ?: 0} lessons taught on TaalimX", style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(24.dp))
            PrimaryButton("Book a lesson", onClick = { onBook(t.id) })
        }
    }
}

// ---------- Booking ----------

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun BookClassScreen(
    teacherId: Int,
    onBookedWithCard: () -> Unit,
    onPrepay: (classId: Int, CheckoutDescriptor) -> Unit,
    onSettleBalance: () -> Unit,
) {
    val container = LocalAppContainer.current
    val repo = container.repository
    val vm: BookClassViewModel = viewModel(key = "book-$teacherId") { BookClassViewModel(repo, teacherId) }
    val ui by vm.ui.collectAsState()
    val scope = rememberCoroutineScope()
    var pickDate by remember { mutableStateOf(false) }
    var payBusy by remember { mutableStateOf(false) }
    var payError by remember { mutableStateOf<String?>(null) }
    val haptics = rememberHaptics()

    if (ui.loading) { SkeletonList(); return }
    if (ui.loadError != null) { ErrorBox(ui.loadError!!, onRetry = { vm.load() }); return }
    val teacher = ui.teacher ?: return

    // Booked with a saved card (or weekly): celebrate. Booked for prepay: pick a provider and pay.
    val booked = ui.booked
    val weekly = ui.bookedWeekly
    if (weekly != null || (booked != null && booked.paymentRequired != true)) {
        val slot = ui.slot
        val whenText = slot?.let { "${formatShortDate(ui.date)} at ${it.label ?: formatTime(it.start)}" }.orEmpty()
        SuccessScreen(
            title = if (weekly != null) "Weekly lessons booked" else "You're booked!",
            body = if (weekly != null) {
                "${weekly.created} lessons with ${teacher.firstName} are in your calendar, " +
                    "${formatWeekly(slot?.start)?.let { "on $it" } ?: "every week"} (${zoneShortName()}). " +
                    "Each one is charged to your card after it happens." +
                    (if (weekly.skipped.isNotEmpty()) " ${weekly.skipped.size} week(s) were skipped because the teacher is away." else "")
            } else {
                "${ui.subject} with ${teacher.firstName}, $whenText (${zoneShortName()}). We'll remind you the day before."
            },
            primaryLabel = "View my classes",
            onPrimary = onBookedWithCard,
        )
        return
    }
    if (booked != null && booked.paymentRequired == true) {
        ProviderPickerDialog(
            title = "Pay ${formatMoney(booked.price, booked.currency)} with",
            load = { repo.checkoutProviders(booked.currency) },
            busy = payBusy,
            error = payError,
            onPick = { p ->
                payBusy = true
                payError = null
                scope.launch {
                    repo.checkout(booked.id, p.id)
                        .onSuccess { onPrepay(booked.id, it.checkout) }
                        .onFailure { payError = it.message }
                    payBusy = false
                }
            },
            onDismiss = onBookedWithCard, // class stays booked; pay later from My classes
        )
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        ScreenTitle("Book ${teacher.firstName}")
        Text("${formatMoney(teacher.price, teacher.currency)} per lesson", color = MaterialTheme.colorScheme.primary)
        Spacer(Modifier.height(16.dp))

        if (ui.students.isEmpty()) {
            EmptyBox("Add a child first", "Add your children under Account before booking.")
            return@Column
        }

        Text("Child", style = MaterialTheme.typography.titleMedium)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ui.students.forEach { s ->
                FilterChip(selected = ui.studentId == s.id, onClick = { vm.edit { it.copy(studentId = s.id) } },
                    label = { Text(s.fullName) })
            }
        }
        Spacer(Modifier.height(12.dp))
        Text("Subject", style = MaterialTheme.typography.titleMedium)
        val subjects = teacher.subjects.orEmpty().ifEmpty { listOf("Quran Recitation") }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            subjects.forEach { subject ->
                FilterChip(selected = ui.subject == subject, onClick = { vm.edit { it.copy(subject = subject) } },
                    label = { Text(subject) })
            }
        }
        Spacer(Modifier.height(12.dp))
        Text("Date", style = MaterialTheme.typography.titleMedium)
        OutlinedButton(onClick = { pickDate = true }, modifier = Modifier.fillMaxWidth().height(52.dp)) {
            Text(formatDate(ui.date))
        }
        Spacer(Modifier.height(12.dp))
        Text("Time", style = MaterialTheme.typography.titleMedium)
        Text("Shown in your time (${zoneShortName()})", style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant)
        AnimatedContent(
            targetState = when {
                ui.slotsLoading -> null
                else -> ui.slots
            },
            transitionSpec = { fadeIn(gentleSpring()) togetherWith fadeOut(gentleSpring()) },
            label = "slots",
        ) { slots ->
            when {
                slots == null -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(vertical = 8.dp)) {
                    repeat(4) { ShimmerBlock(Modifier.width(72.dp).height(32.dp)) }
                }
                slots.isEmpty() -> Text("No free times on this day. Try another date.",
                    color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(vertical = 8.dp))
                else -> Column {
                    // Fewer choices at a time: group by part of day
                    slotGroups(slots).forEach { (part, group) ->
                        Text(part, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.padding(top = 8.dp))
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            group.forEach { slot ->
                                FilterChip(
                                    selected = ui.slot == slot,
                                    onClick = { haptics.tick(); vm.edit { it.copy(slot = slot) } },
                                    label = { Text(slot.label ?: formatTime(slot.start)) },
                                )
                            }
                        }
                    }
                    // A quiet hint for families in another timezone from the teacher
                    val picked = ui.slot
                    if (picked?.teacherLabel != null && picked.teacherLabel != picked.label) {
                        Text("Teacher's time: ${picked.teacherLabel}", style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 6.dp))
                    }
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        Text("Where", style = MaterialTheme.typography.titleMedium)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = ui.online, onClick = { vm.edit { it.copy(online = true) } }, label = { Text("Online") })
            FilterChip(selected = !ui.online, onClick = { vm.edit { it.copy(online = false) } }, label = { Text("In person") })
        }
        Spacer(Modifier.height(12.dp))
        Text("Payment", style = MaterialTheme.typography.titleMedium)
        val card = ui.defaultCard
        if (card != null) {
            PaymentOption(
                selected = ui.payAfterWithCard,
                title = "Charge ${card.brand ?: "card"} •••• ${card.last4 ?: ""} after the class",
                subtitle = "Nothing is charged until the lesson is done.",
                onClick = { vm.edit { it.copy(payAfterWithCard = true) } },
            )
        }
        PaymentOption(
            selected = card == null || !ui.payAfterWithCard,
            title = "Pay now",
            subtitle = "Pay by card or PayPal. The class is confirmed once paid.",
            onClick = { vm.edit { it.copy(payAfterWithCard = false, repeatWeekly = false) } },
        )
        AnimatedVisibility(
            card != null && ui.payAfterWithCard,
            enter = fadeIn() + expandVertically(gentleSpring()),
            exit = fadeOut() + shrinkVertically(gentleSpring()),
        ) {
            ListItem(
                headlineContent = { Text("Repeat weekly") },
                supportingContent = {
                    Text(
                        ui.slot?.let { slot -> formatWeekly(slot.start)?.let { "$it. Stop any time." } }
                            ?: "Same day and time every week. Stop any time."
                    )
                },
                trailingContent = {
                    Switch(checked = ui.repeatWeekly, onCheckedChange = { on -> haptics.tick(); vm.edit { it.copy(repeatWeekly = on) } })
                },
                modifier = Modifier.fillMaxWidth().clickable { haptics.tick(); vm.edit { it.copy(repeatWeekly = !it.repeatWeekly) } },
            )
        }

        if (ui.outstandingBlock) {
            Spacer(Modifier.height(12.dp))
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)) {
                Column(Modifier.padding(16.dp)) {
                    Text(ui.error ?: "You have unpaid lessons", style = MaterialTheme.typography.bodyMedium)
                    TextButton(onClick = onSettleBalance) { Text("Settle unpaid lessons") }
                }
            }
        } else {
            InlineError(ui.error)
        }
        Spacer(Modifier.height(20.dp))
        LaunchedEffect(ui.error) { if (ui.error != null) haptics.reject() }
        PrimaryButton(
            if (ui.repeatWeekly && card != null && ui.payAfterWithCard) "Book weekly lessons" else "Book lesson",
            enabled = ui.studentId != null && ui.subject != null && ui.slot != null,
            loading = ui.submitting,
            loadingText = ui.stage,
            onClick = vm::book,
        )
    }

    if (pickDate) {
        val today = today()
        val state = rememberDatePickerState(
            initialSelectedDateMillis = ui.date.atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli(),
            selectableDates = object : SelectableDates {
                override fun isSelectableDate(utcTimeMillis: Long) =
                    !Instant.ofEpochMilli(utcTimeMillis).atZone(ZoneOffset.UTC).toLocalDate().isBefore(today)
            },
        )
        DatePickerDialog(
            onDismissRequest = { pickDate = false },
            confirmButton = {
                TextButton(onClick = {
                    state.selectedDateMillis?.let { vm.setDate(Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate()) }
                    pickDate = false
                }) { Text("OK") }
            },
            dismissButton = { TextButton(onClick = { pickDate = false }) { Text("Cancel") } },
        ) { DatePicker(state = state) }
    }
}

/** Morning / Afternoon / Evening, by the slot's viewer label ("15:30", device time). */
private fun slotGroups(slots: List<Slot>): List<Pair<String, List<Slot>>> =
    slots.groupBy { slot ->
        val hour = slot.label?.substringBefore(':')?.toIntOrNull()
            ?: parseInstant(slot.start)?.atZone(java.time.ZoneId.systemDefault())?.hour ?: 12
        when {
            hour < 12 -> "Morning"
            hour < 17 -> "Afternoon"
            else -> "Evening"
        }
    }.toList()

@Composable
private fun PaymentOption(selected: Boolean, title: String, subtitle: String, onClick: () -> Unit) {
    ListItem(
        headlineContent = { Text(title) },
        supportingContent = { Text(subtitle) },
        leadingContent = { RadioButton(selected = selected, onClick = null) },
        modifier = Modifier.fillMaxWidth().clickable(role = Role.RadioButton, onClick = onClick),
    )
}

// ---------- My classes ----------

/** "$25.00 + R 150.00" when a parent owes in more than one currency. */
private fun Outstanding.totalsText(): String =
    totals.takeIf { it.isNotEmpty() }?.joinToString(" + ") { formatMoney(it.total, it.currency) }
        ?: formatMoney(total, currency ?: items.firstOrNull()?.currency)

@Composable
fun OutstandingBanner(outstanding: Outstanding?, onRetry: (Int) -> Unit) {
    if (outstanding == null || outstanding.items.isEmpty()) return
    Card(
        Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer),
    ) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.WarningAmber, contentDescription = null)
                Spacer(Modifier.width(8.dp))
                Text("Unpaid lessons: ${outstanding.totalsText()}", style = MaterialTheme.typography.titleMedium)
            }
            Text("Your card couldn't be charged. Settle these to keep booking — your teacher is waiting to be paid.",
                style = MaterialTheme.typography.bodyMedium)
            outstanding.items.forEach { item ->
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("${item.subject ?: "Lesson"} · ${formatMoney(item.amount, item.currency)}", style = MaterialTheme.typography.bodyMedium)
                        Text(formatDateTime(item.startTime), style = MaterialTheme.typography.bodySmall)
                        item.lastChargeError?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                    }
                    Button(onClick = { onRetry(item.paymentId) }) { Text("Pay now") }
                }
            }
        }
    }
}

@Composable
fun ClassCard(
    item: ClassItem,
    counterpart: String,
    modifier: Modifier = Modifier,
    actions: @Composable () -> Unit = {},
) {
    Card(modifier.fillMaxWidth().animateContentSize(gentleSpring())) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(item.subject, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                StatusBadge(item.status, item.billingMode)
            }
            Spacer(Modifier.height(4.dp))
            Text(formatDateTime(item.startTime), style = MaterialTheme.typography.bodyMedium)
            Text(counterpart, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (item.isOnline) {
                    Icon(Icons.Outlined.Videocam, contentDescription = "Online", Modifier.height(16.dp))
                    Spacer(Modifier.width(4.dp))
                }
                Text(
                    "${if (item.isOnline) "Online" else "In person"} · ${formatMoney(item.price, item.currency)}",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            Spacer(Modifier.height(8.dp))
            FlowRowActions(actions)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FlowRowActions(actions: @Composable () -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) { actions() }
}

@Composable
fun ParentClassesScreen(
    onPay: (classId: Int, CheckoutDescriptor) -> Unit,
    onJoin: (Int) -> Unit,
    onFindTeacher: () -> Unit,
    onWeekly: () -> Unit = {},
) {
    val container = LocalAppContainer.current
    val repo = container.repository
    val vm: ParentClassesViewModel = viewModel { ParentClassesViewModel(repo) }
    val ui by vm.ui.collectAsState()
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    var payFor by remember { mutableStateOf<ClassItem?>(null) }
    var cancelFor by remember { mutableStateOf<ClassItem?>(null) }
    var payBusy by remember { mutableStateOf(false) }
    var payError by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(ui.message) {
        ui.message?.let { snackbar.showSnackbar(it); vm.consumeMessage() }
    }

    Column(Modifier.fillMaxSize()) {
        LoadStateContent(ui.state, onRetry = { vm.load() }) { classes ->
            LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        ScreenTitle("My classes", Modifier.weight(1f))
                        TextButton(onClick = onWeekly) { Text("Weekly lessons") }
                    }
                }
                item { OutstandingBanner(ui.outstanding) { vm.retry(it) } }
                if (classes.isEmpty()) {
                    item {
                        EmptyBox("No classes yet", "Book a lesson with one of our vetted teachers.") {
                            Button(onClick = onFindTeacher) { Text("Find a teacher") }
                        }
                    }
                }
                items(classes, key = { it.id }) { c ->
                    ClassCard(c, "${c.studentName} with ${c.teacherName}", Modifier.animateItem(placementSpec = gentleSpring())) {
                        if (c.status == "scheduled") {
                            Button(onClick = { payFor = c }) { Text("Pay now") }
                        }
                        if (c.status == "confirmed" && c.isOnline && isInJoinWindow(c.startTime, c.endTime)) {
                            Button(onClick = { onJoin(c.id) }) { Text("Join classroom") }
                        }
                        if (c.status == "scheduled" || c.status == "confirmed") {
                            OutlinedButton(onClick = { cancelFor = c }, enabled = ui.busyClassId != c.id) { Text("Cancel") }
                        }
                    }
                }
            }
        }
        SnackbarHost(snackbar)
    }

    payFor?.let { c ->
        ProviderPickerDialog(
            title = "Pay ${formatMoney(c.price, c.currency)} with",
            load = { repo.checkoutProviders(c.currency) },
            busy = payBusy,
            error = payError,
            onPick = { p ->
                payBusy = true
                payError = null
                scope.launch {
                    repo.checkout(c.id, p.id)
                        .onSuccess { payFor = null; onPay(c.id, it.checkout) }
                        .onFailure { payError = it.message }
                    payBusy = false
                }
            },
            onDismiss = { payFor = null; payError = null },
        )
    }

    cancelFor?.let { c ->
        AlertDialog(
            onDismissRequest = { cancelFor = null },
            title = { Text("Cancel this class?") },
            text = {
                Text(
                    when {
                        c.status == "confirmed" && c.billingMode != "pay_after" ->
                            "You've already paid. TaalimX will refund you after the cancellation."
                        c.billingMode == "pay_after" -> "Your card won't be charged for this class."
                        else -> "The booking will be removed."
                    }
                )
            },
            confirmButton = {
                TextButton(onClick = { vm.cancel(c, "Cancelled by parent in app"); cancelFor = null }) { Text("Cancel class") }
            },
            dismissButton = { TextButton(onClick = { cancelFor = null }) { Text("Keep it") } },
        )
    }
}

// ---------- Saved cards ----------

@Composable
fun PaymentMethodsScreen(cardReturned: Boolean, onCardReturnHandled: () -> Unit, onAddCard: (CheckoutDescriptor) -> Unit) {
    val container = LocalAppContainer.current
    val repo = container.repository
    val vm: PaymentMethodsViewModel = viewModel { PaymentMethodsViewModel(repo) }
    val ui by vm.ui.collectAsState()
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    var picking by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(cardReturned) {
        if (cardReturned) { vm.awaitNewCard(); onCardReturnHandled() }
    }
    LaunchedEffect(ui.message) { ui.message?.let { snackbar.showSnackbar(it); vm.consumeMessage() } }

    Column(Modifier.fillMaxSize()) {
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.weight(1f)) {
            item { ScreenTitle("Cards") }
            item {
                Text("Your default card is charged automatically after each lesson booked with “card after class”.",
                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            item { OutstandingBanner(ui.outstanding) { vm.retry(it) } }
            if (ui.waitingForCard) item { Text("Confirming your new card…") }
            when (val s = ui.state) {
                LoadState.Loading -> item { LoadingBox(Modifier.height(120.dp)) }
                is LoadState.Error -> item { ErrorBox(s.message, onRetry = { vm.load() }) }
                is LoadState.Data -> {
                    if (s.value.isEmpty()) item { EmptyBox("No saved cards", "Save a card to pay after each class.") }
                    items(s.value, key = { it.id }) { card ->
                        Card(Modifier.fillMaxWidth()) {
                            ListItem(
                                headlineContent = { Text("${card.brand ?: "Card"} •••• ${card.last4 ?: "····"}") },
                                supportingContent = {
                                    Text(listOfNotNull(
                                        card.expMonth?.let { m -> "Expires ${"%02d".format(m)}/${card.expYear}" },
                                        "via ${card.provider.replaceFirstChar { it.uppercase() }}",
                                        if (card.isDefault) "Default" else null,
                                    ).joinToString(" · "))
                                },
                                leadingContent = { Icon(Icons.Outlined.CreditCard, contentDescription = null) },
                            )
                            Row(Modifier.padding(horizontal = 8.dp, vertical = 4.dp)) {
                                if (!card.isDefault) TextButton(onClick = { vm.setDefault(card.id) }) { Text("Make default") }
                                TextButton(onClick = { vm.remove(card.id) }) { Text("Remove") }
                            }
                        }
                    }
                }
            }
        }
        Column(Modifier.padding(16.dp)) {
            PrimaryButton("Add a card", onClick = { picking = true })
        }
        SnackbarHost(snackbar)
    }

    if (picking) {
        ProviderPickerDialog(
            title = "Save a card with",
            load = { repo.cardProviders() },
            busy = busy,
            error = error,
            onPick = { p ->
                busy = true
                error = null
                scope.launch {
                    repo.addCard(p.id, "/parent/payment-methods")
                        .onSuccess { picking = false; onAddCard(it.checkout) }
                        .onFailure { error = it.message }
                    busy = false
                }
            },
            onDismiss = { picking = false },
        )
    }
}

// ---------- Account ----------

@Composable
fun AccountScreen(email: String, onLogout: () -> Unit, extra: @Composable () -> Unit = {}) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        ScreenTitle("Account")
        Spacer(Modifier.height(8.dp))
        Text(email, style = MaterialTheme.typography.bodyLarge)
        Spacer(Modifier.height(16.dp))
        extra()
        Spacer(Modifier.height(24.dp))
        OutlinedButton(onClick = onLogout, modifier = Modifier.fillMaxWidth().height(52.dp)) { Text("Sign out") }
        Spacer(Modifier.height(8.dp))
        za.co.taalimx.app.ui.common.DeleteAccountButton()
    }
}

@Composable
fun ParentChildrenSection() {
    val container = LocalAppContainer.current
    val vm: OnboardingViewModel = viewModel(key = "children") { OnboardingViewModel(container.repository) }
    val ui by vm.ui.collectAsState()
    Text("Children", style = MaterialTheme.typography.titleMedium)
    ui.children.forEach { child ->
        ListItem(headlineContent = { Text(child.fullName) },
            supportingContent = { Text(child.level?.replaceFirstChar { it.uppercase() } ?: "") })
    }
    Spacer(Modifier.height(8.dp))
    AddChildForm(busy = ui.busy, error = ui.error, defaultLastName = ui.lastName) { child, reset -> vm.addChild(child, reset) }
}
