package za.co.taalimx.app.ui.teacher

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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import za.co.taalimx.app.ui.common.Card
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import za.co.taalimx.app.data.TaalimXRepository
import za.co.taalimx.app.data.api.ApiException
import za.co.taalimx.app.data.model.ClassItem
import za.co.taalimx.app.data.model.PayoutDetailsUpdate
import za.co.taalimx.app.data.model.Wallet
import za.co.taalimx.app.ui.common.EmptyBox
import za.co.taalimx.app.ui.common.FormField
import za.co.taalimx.app.ui.common.InlineError
import za.co.taalimx.app.ui.common.LoadState
import za.co.taalimx.app.ui.common.LoadStateContent
import za.co.taalimx.app.ui.common.LoadingBox
import za.co.taalimx.app.ui.common.LocalAppContainer
import za.co.taalimx.app.ui.common.PrimaryButton
import za.co.taalimx.app.ui.common.StatusBadge
import za.co.taalimx.app.ui.common.toLoadState
import za.co.taalimx.app.ui.parent.ClassCard
import za.co.taalimx.app.ui.parent.ScreenTitle
import za.co.taalimx.app.util.formatDateTime
import za.co.taalimx.app.util.formatMoney
import za.co.taalimx.app.util.hasStarted
import za.co.taalimx.app.util.isInJoinWindow

// ---------- View models ----------

data class TeacherClassesUi(
    val state: LoadState<List<ClassItem>> = LoadState.Loading,
    val completing: Int? = null,
    val message: String? = null,
    /** Shown in a dialog: the classroom attendance rule wasn't met. */
    val attendanceProblem: String? = null,
)

class TeacherClassesViewModel(private val repo: TaalimXRepository) : ViewModel() {
    private val _ui = MutableStateFlow(TeacherClassesUi())
    val ui: StateFlow<TeacherClassesUi> = _ui.asStateFlow()

    init { load() }

    fun load() = viewModelScope.launch {
        _ui.update { it.copy(state = LoadState.Loading) }
        _ui.update { it.copy(state = repo.teacherClasses().toLoadState()) }
    }

    fun complete(item: ClassItem) = viewModelScope.launch {
        _ui.update { it.copy(completing = item.id) }
        repo.completeClass(item.id)
            .onSuccess { res ->
                val msg = when {
                    res.payout != null && res.payout.toString() != "null" ->
                        "Class completed — ${formatMoney(res.earning?.netAmount, res.earning?.currency ?: item.currency)} sent to your Stripe account"
                    res.charge?.status == "failed" ->
                        "Class completed. The parent's card was declined — you'll be paid as soon as they settle."
                    res.earning?.netAmount != null ->
                        "Class completed — ${formatMoney(res.earning.netAmount, res.earning.currency ?: item.currency)} released to your balance"
                    else -> "Class completed"
                }
                _ui.update { it.copy(completing = null, message = msg) }
                load()
            }
            .onFailure { e ->
                val api = e as? ApiException
                _ui.update {
                    if (api?.code == "ATTENDANCE_REQUIRED") it.copy(completing = null, attendanceProblem = api.message)
                    else it.copy(completing = null, message = e.message)
                }
            }
    }

    fun dismiss() = _ui.update { it.copy(message = null, attendanceProblem = null) }
}

class WalletViewModel(private val repo: TaalimXRepository) : ViewModel() {
    private val _state = MutableStateFlow<LoadState<Wallet>>(LoadState.Loading)
    val state: StateFlow<LoadState<Wallet>> = _state.asStateFlow()

    init { load() }

    fun load() = viewModelScope.launch {
        _state.value = LoadState.Loading
        _state.value = repo.wallet().toLoadState()
    }
}

data class PayoutForm(
    val loading: Boolean = true,
    /** ISO-2 country of the bank; defaults to the device's region. */
    val bankCountry: String = java.util.Locale.getDefault().country.ifBlank { "US" },
    val bankName: String = "",
    val accountHolder: String = "",
    val accountNumber: String = "",
    val maskedNumber: String? = null,
    val branchCode: String = "",
    val accountType: String? = null,
    val swift: String = "",
    val saving: Boolean = false,
    val error: String? = null,
    val saved: Boolean = false,
) {
    /** South African accounts need a branch code; elsewhere an IBAN/SWIFT usually identifies the bank. */
    val isZa get() = bankCountry == "ZA"
    val accountNumberClean get() = accountNumber.replace(" ", "")
}

class PayoutDetailsViewModel(private val repo: TaalimXRepository) : ViewModel() {
    private val _ui = MutableStateFlow(PayoutForm())
    val ui: StateFlow<PayoutForm> = _ui.asStateFlow()

    init {
        viewModelScope.launch {
            val d = repo.payoutDetails().getOrNull()
            _ui.update {
                it.copy(
                    loading = false,
                    bankCountry = d?.bankCountry ?: it.bankCountry,
                    swift = d?.swift.orEmpty(),
                    bankName = d?.bankName.orEmpty(),
                    accountHolder = d?.accountHolder.orEmpty(),
                    maskedNumber = d?.accountNumberMasked,
                    branchCode = d?.branchCode.orEmpty(),
                    accountType = d?.accountType,
                )
            }
        }
    }

    fun edit(transform: (PayoutForm) -> PayoutForm) = _ui.update { transform(it).copy(saved = false) }

    fun save() = viewModelScope.launch {
        val f = _ui.value
        _ui.update { it.copy(saving = true, error = null) }
        repo.savePayoutDetails(
            PayoutDetailsUpdate(
                bankCountry = f.bankCountry,
                bankName = f.bankName.trim(),
                accountHolder = f.accountHolder.trim(),
                accountNumber = f.accountNumber.trim(),
                branchCode = f.branchCode.trim().ifBlank { null },
                accountType = f.accountType ?: if (f.isZa) "cheque" else null,
                swift = f.swift.trim().ifBlank { null },
            )
        ).onSuccess {
            _ui.update {
                it.copy(saving = false, saved = true, accountNumber = "",
                    maskedNumber = "••••" + f.accountNumber.trim().takeLast(4))
            }
        }.onFailure { e -> _ui.update { it.copy(saving = false, error = e.message) } }
    }
}

// ---------- Screens ----------

@Composable
fun TeacherClassesScreen(onJoin: (Int) -> Unit) {
    val container = LocalAppContainer.current
    val vm: TeacherClassesViewModel = viewModel { TeacherClassesViewModel(container.repository) }
    val ui by vm.ui.collectAsState()
    var tab by remember { mutableIntStateOf(0) }
    var confirm by remember { mutableStateOf<ClassItem?>(null) }
    val snackbar = remember { SnackbarHostState() }

    LaunchedEffect(ui.message) { ui.message?.let { snackbar.showSnackbar(it); vm.dismiss() } }

    Column(Modifier.fillMaxSize()) {
        ScreenTitle("My classes", Modifier.padding(start = 16.dp, top = 16.dp, end = 16.dp, bottom = 8.dp))
        val tabs = listOf("Upcoming", "To complete", "Completed")
        TabRow(selectedTabIndex = tab) {
            tabs.forEachIndexed { i, label -> Tab(selected = tab == i, onClick = { tab = i }, text = { Text(label) }) }
        }
        LoadStateContent(ui.state, onRetry = { vm.load() }) { all ->
            val list = when (tab) {
                0 -> all.filter { it.status in setOf("scheduled", "confirmed") && !hasStarted(it.startTime) }.sortedBy { it.startTime }
                1 -> all.filter { it.status == "confirmed" && hasStarted(it.startTime) }.sortedBy { it.startTime }
                else -> all.filter { it.status == "completed" }
            }
            if (list.isEmpty()) {
                EmptyBox(
                    when (tab) { 0 -> "No upcoming classes"; 1 -> "Nothing to complete"; else -> "No completed classes yet" },
                    if (tab == 1) "Classes appear here once they've started." else null,
                )
            } else {
                LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    items(list, key = { it.id }) { c ->
                        val parent = listOfNotNull(c.parentFirstName, c.parentLastName).joinToString(" ")
                        ClassCard(c, "${c.studentName} · parent $parent") {
                            if (c.status == "confirmed" && c.isOnline && isInJoinWindow(c.startTime, c.endTime)) {
                                Button(onClick = { onJoin(c.id) }) { Text("Start classroom") }
                            }
                            if (c.status == "confirmed" && hasStarted(c.startTime)) {
                                Button(onClick = { confirm = c }, enabled = ui.completing != c.id) {
                                    Text(if (ui.completing == c.id) "Completing…" else "Mark complete")
                                }
                            }
                        }
                    }
                }
            }
        }
        SnackbarHost(snackbar)
    }

    confirm?.let { c ->
        AlertDialog(
            onDismissRequest = { confirm = null },
            title = { Text("Mark class as complete?") },
            text = {
                Text(
                    if (c.billingMode == "pay_after") "The parent's saved card will be charged and your share released."
                    else "Your share of ${formatMoney(c.price, c.currency)} (less commission) will be released to your balance."
                )
            },
            confirmButton = { TextButton(onClick = { vm.complete(c); confirm = null }) { Text("Complete") } },
            dismissButton = { TextButton(onClick = { confirm = null }) { Text("Not yet") } },
        )
    }
    ui.attendanceProblem?.let { msg ->
        AlertDialog(
            onDismissRequest = vm::dismiss,
            title = { Text("Classroom attendance needed") },
            text = { Text(msg) },
            confirmButton = { TextButton(onClick = vm::dismiss) { Text("OK") } },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun WalletScreen() {
    val container = LocalAppContainer.current
    val vm: WalletViewModel = viewModel { WalletViewModel(container.repository) }
    val state by vm.state.collectAsState()

    LoadStateContent(state, onRetry = { vm.load() }) { w ->
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item { ScreenTitle("Earnings") }
            item {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Tile("Available", w.totals.available, w.currency, "Ready for the next payout")
                    Tile("Awaiting class", w.totals.held, w.currency, "Paid by parents, class not done yet")
                    Tile("In payout", w.totals.inPayout, w.currency, "Being transferred")
                    Tile("Paid out", w.totals.paidOut, w.currency, "All time")
                }
            }
            // Earned in a currency the teacher used to price in
            items(w.otherCurrencies, key = { "c${it.currency}" }) { b ->
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(12.dp)) {
                        Text("Also in ${b.currency}", style = MaterialTheme.typography.labelLarge)
                        Text(
                            "Available ${formatMoney(b.available, b.currency)} · awaiting ${formatMoney(b.held, b.currency)} · " +
                                "in payout ${formatMoney(b.inPayout, b.currency)} · paid ${formatMoney(b.paidOut, b.currency)}",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                }
            }
            if (!w.hasBankDetails && w.payoutMethod != "stripe") {
                item {
                    Text("Add your bank details under Payouts so we can pay you.",
                        color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
                }
            }
            item { Text("Lessons", style = MaterialTheme.typography.titleMedium) }
            if (w.earnings.isEmpty()) item { EmptyBox("No earnings yet") }
            items(w.earnings, key = { "e${it.id}" }) { e ->
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("${e.subject ?: "Lesson"} · ${e.studentName ?: ""}", Modifier.weight(1f),
                                style = MaterialTheme.typography.bodyLarge)
                            StatusBadge(e.status)
                        }
                        Text(formatDateTime(e.startTime), style = MaterialTheme.typography.bodySmall)
                        Text("Lesson ${formatMoney(e.gross, e.currency)} · commission ${formatMoney(e.commission, e.currency)} · " +
                            "you earn ${formatMoney(e.net, e.currency)}",
                            style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
            item { HorizontalDivider(); Text("Payouts", style = MaterialTheme.typography.titleMedium) }
            if (w.payouts.isEmpty()) item { Text("No payouts yet.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
            items(w.payouts, key = { "p${it.id}" }) { p ->
                Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("${formatMoney(p.amount, p.currency)} · ${if (p.method == "stripe") "Stripe" else "EFT"}")
                        Text(formatDateTime(p.processedAt ?: p.createdAt) + (p.reference?.let { " · $it" } ?: ""),
                            style = MaterialTheme.typography.bodySmall)
                    }
                    StatusBadge(p.status)
                }
            }
        }
    }
}

private fun countryName(code: String): String =
    java.util.Locale("", code).getDisplayCountry(java.util.Locale.getDefault()).ifBlank { code }

@Composable
private fun CountryPickerDialog(onDismiss: () -> Unit, onPick: (String) -> Unit) {
    var query by remember { mutableStateOf("") }
    val all = remember {
        java.util.Locale.getISOCountries().map { it to countryName(it) }.sortedBy { it.second }
    }
    val shown = remember(query) { all.filter { (code, name) -> query.isBlank() || name.contains(query.trim(), true) || code.equals(query.trim(), true) } }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Bank country") },
        text = {
            Column {
                androidx.compose.material3.OutlinedTextField(
                    value = query, onValueChange = { query = it }, singleLine = true,
                    placeholder = { Text("Search") }, modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(8.dp))
                LazyColumn(Modifier.heightIn(max = 360.dp)) {
                    items(shown, key = { it.first }) { (code, name) ->
                        ListItem(
                            headlineContent = { Text(name) },
                            trailingContent = { Text(code, color = MaterialTheme.colorScheme.onSurfaceVariant) },
                            modifier = Modifier.fillMaxWidth().clickable { onPick(code) },
                        )
                    }
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun Tile(label: String, amount: Double?, currency: String?, hint: String) {
    Card(Modifier.fillMaxWidth(0.48f)) {
        Column(Modifier.padding(12.dp)) {
            Text(label, style = MaterialTheme.typography.labelLarge)
            Text(formatMoney(amount, currency), style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.primary)
            Text(hint, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PayoutDetailsScreen() {
    val container = LocalAppContainer.current
    val vm: PayoutDetailsViewModel = viewModel { PayoutDetailsViewModel(container.repository) }
    val f by vm.ui.collectAsState()
    if (f.loading) { LoadingBox(); return }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(16.dp)) {
        ScreenTitle("Payouts")
        Text("We pay your available balance to this bank account.", style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(16.dp))
        var pickCountry by remember { mutableStateOf(false) }
        OutlinedButton(onClick = { pickCountry = true }, modifier = Modifier.fillMaxWidth().height(52.dp)) {
            Text("Bank country: ${countryName(f.bankCountry)}")
        }
        if (pickCountry) {
            CountryPickerDialog(
                onDismiss = { pickCountry = false },
                onPick = { code -> vm.edit { it.copy(bankCountry = code, accountType = null) }; pickCountry = false },
            )
        }
        Spacer(Modifier.height(8.dp))
        FormField(f.bankName, { v -> vm.edit { it.copy(bankName = v) } }, "Bank name")
        Spacer(Modifier.height(8.dp))
        FormField(f.accountHolder, { v -> vm.edit { it.copy(accountHolder = v) } }, "Account holder")
        Spacer(Modifier.height(8.dp))
        FormField(
            f.accountNumber,
            { v -> vm.edit { it.copy(accountNumber = v.filter { c -> c.isLetterOrDigit() || c == ' ' }.uppercase()) } },
            "Account number or IBAN",
            keyboardType = KeyboardType.Ascii,
            supportingText = f.maskedNumber?.let { "Current: $it — enter the full number to change it" },
        )
        Spacer(Modifier.height(8.dp))
        if (f.isZa) {
            FormField(f.branchCode, { v -> vm.edit { it.copy(branchCode = v.filter(Char::isDigit)) } }, "Branch code",
                keyboardType = KeyboardType.Number)
            Spacer(Modifier.height(8.dp))
        }
        FormField(
            f.swift, { v -> vm.edit { it.copy(swift = v.filter(Char::isLetterOrDigit).uppercase().take(11)) } },
            if (f.isZa) "SWIFT / BIC (optional)" else "SWIFT / BIC",
            keyboardType = KeyboardType.Ascii,
            supportingText = "8 or 11 letters and digits, from your bank",
        )
        Spacer(Modifier.height(12.dp))
        Text("Account type", style = MaterialTheme.typography.labelLarge)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val types = if (f.isZa) listOf("cheque", "savings", "transmission") else listOf("current", "savings")
            val selected = f.accountType ?: if (f.isZa) "cheque" else null
            types.forEach { t ->
                FilterChip(selected = selected == t, onClick = { vm.edit { it.copy(accountType = t) } },
                    label = { Text(t.replaceFirstChar { it.uppercase() }) })
            }
        }
        InlineError(f.error)
        if (f.saved) Text("Saved", color = MaterialTheme.colorScheme.primary)
        Spacer(Modifier.height(16.dp))
        PrimaryButton(
            "Save bank details",
            enabled = f.bankName.isNotBlank() && f.accountHolder.isNotBlank() &&
                f.accountNumberClean.length in 6..34 && (!f.isZa || f.branchCode.length in 4..10) &&
                (f.swift.isBlank() || f.swift.length == 8 || f.swift.length == 11),
            loading = f.saving,
            onClick = vm::save,
        )
    }
}
