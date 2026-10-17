package za.co.taalimx.app.ui.parent

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChildCare
import androidx.compose.material.icons.outlined.CreditCard
import za.co.taalimx.app.ui.common.Card
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.launch
import za.co.taalimx.app.data.model.NewStudent
import za.co.taalimx.app.ui.common.FormField
import za.co.taalimx.app.ui.common.InlineError
import za.co.taalimx.app.ui.common.LoadingBox
import za.co.taalimx.app.ui.common.LocalAppContainer
import za.co.taalimx.app.ui.common.PrimaryButton
import za.co.taalimx.app.ui.payment.ProviderPickerDialog
import za.co.taalimx.app.data.model.CheckoutDescriptor
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

private val STEP_TITLES = listOf("Your details", "Your children", "Payment card", "All set")

/**
 * @param cardReturned true when the user just came back from the provider's save-card page
 * @param onStartCardSetup opens the provider's save-card page in the checkout WebView
 */
@Composable
fun OnboardingScreen(
    cardReturned: Boolean,
    onCardReturnHandled: () -> Unit,
    onStartCardSetup: (CheckoutDescriptor) -> Unit,
    onDone: () -> Unit,
) {
    val container = LocalAppContainer.current
    val vm: OnboardingViewModel = viewModel { OnboardingViewModel(container.repository) }
    val ui by vm.ui.collectAsState()

    LaunchedEffect(cardReturned) {
        if (cardReturned) {
            vm.goTo(2)
            vm.refreshCards()
            onCardReturnHandled()
        }
    }
    LaunchedEffect(ui.done) { if (ui.done) onDone() }

    if (ui.loading) {
        LoadingBox()
        return
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(24.dp)) {
        Text("Welcome to TaalimX", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
        Spacer(Modifier.height(8.dp))
        Text(
            "Step ${ui.step + 1} of 4 · ${STEP_TITLES[ui.step]}",
            style = MaterialTheme.typography.headlineMedium,
            modifier = Modifier.semantics { heading() },
        )
        Spacer(Modifier.height(12.dp))
        LinearProgressIndicator(progress = { (ui.step + 1) / 4f }, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(24.dp))

        when (ui.step) {
            0 -> {
                FormField(ui.firstName, { v -> vm.edit { it.copy(firstName = v) } }, "First name")
                Spacer(Modifier.height(8.dp))
                FormField(ui.lastName, { v -> vm.edit { it.copy(lastName = v) } }, "Last name")
                Spacer(Modifier.height(8.dp))
                FormField(ui.phone, { v -> vm.edit { it.copy(phone = v) } }, "Phone number", keyboardType = KeyboardType.Phone)
                Spacer(Modifier.height(8.dp))
                FormField(ui.address, { v -> vm.edit { it.copy(address = v) } }, "Suburb / city (optional)")
                InlineError(ui.error)
                Spacer(Modifier.height(16.dp))
                PrimaryButton(
                    "Continue",
                    enabled = ui.firstName.isNotBlank() && ui.lastName.isNotBlank() && ui.phone.isNotBlank(),
                    loading = ui.busy,
                    onClick = vm::saveProfile,
                )
            }
            1 -> {
                ui.children.forEach { child ->
                    ListItem(
                        headlineContent = { Text(child.fullName) },
                        supportingContent = { Text(child.level?.replaceFirstChar { it.uppercase() } ?: "") },
                        leadingContent = { Icon(Icons.Outlined.ChildCare, contentDescription = null) },
                    )
                }
                Spacer(Modifier.height(8.dp))
                AddChildForm(busy = ui.busy, error = ui.error, defaultLastName = ui.lastName) { child, reset ->
                    vm.addChild(child, reset)
                }
                Spacer(Modifier.height(16.dp))
                PrimaryButton("Continue", enabled = ui.children.isNotEmpty(), onClick = { vm.goTo(2) })
                TextButton(onClick = { vm.goTo(0) }, modifier = Modifier.fillMaxWidth()) { Text("Back") }
            }
            2 -> CardStep(
                hasCard = ui.cards.isNotEmpty(),
                cardLabel = ui.cards.firstOrNull()?.let { "${it.brand ?: "Card"} •••• ${it.last4 ?: ""}" },
                onStartCardSetup = onStartCardSetup,
                onContinue = { vm.goTo(3) },
                onBack = { vm.goTo(1) },
            )
            else -> {
                Text(
                    if (ui.cards.isNotEmpty())
                        "You're ready. Book a lesson and your saved card is charged automatically once the class is done."
                    else
                        "You're ready. You'll pay for each lesson when you book it. You can save a card any time under Cards.",
                    style = MaterialTheme.typography.bodyLarge,
                )
                InlineError(ui.error)
                Spacer(Modifier.height(24.dp))
                PrimaryButton("Find a teacher", loading = ui.busy, onClick = vm::finish)
                TextButton(onClick = { vm.goTo(2) }, modifier = Modifier.fillMaxWidth()) { Text("Back") }
            }
        }
    }
}

@Composable
private fun CardStep(
    hasCard: Boolean,
    cardLabel: String?,
    onStartCardSetup: (CheckoutDescriptor) -> Unit,
    onContinue: () -> Unit,
    onBack: () -> Unit,
) {
    val repo = LocalAppContainer.current.repository
    val scope = rememberCoroutineScope()
    var picking by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Icon(Icons.Outlined.CreditCard, contentDescription = null)
                Text("Pay after each class", style = MaterialTheme.typography.titleMedium)
            }
            Spacer(Modifier.height(8.dp))
            Text(
                "Save a card once and we charge it automatically when your child's lesson is done — like Uber. " +
                    "Card details are stored by our payment provider, never by TaalimX.",
                style = MaterialTheme.typography.bodyMedium,
            )
            if (hasCard) {
                Spacer(Modifier.height(8.dp))
                Text("Saved: $cardLabel", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
            }
        }
    }
    Spacer(Modifier.height(16.dp))
    if (!hasCard) {
        PrimaryButton("Save a card", onClick = { picking = true })
        Spacer(Modifier.height(8.dp))
        OutlinedButton(onClick = onContinue, modifier = Modifier.fillMaxWidth().height(52.dp)) {
            Text("Skip — I'll pay per booking")
        }
    } else {
        PrimaryButton("Continue", onClick = onContinue)
    }
    TextButton(onClick = onBack, modifier = Modifier.fillMaxWidth()) { Text("Back") }

    if (picking) {
        ProviderPickerDialog(
            title = "Save a card with",
            load = { repo.cardProviders() },
            busy = busy,
            error = error,
            onPick = { provider ->
                busy = true
                error = null
                scope.launch {
                    repo.addCard(provider.id, "/parent/onboarding")
                        .onSuccess { picking = false; onStartCardSetup(it.checkout) }
                        .onFailure { error = it.message }
                    busy = false
                }
            },
            onDismiss = { picking = false },
        )
    }
}

private val LEVELS = listOf("beginner", "intermediate", "advanced", "expert")

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun AddChildForm(
    busy: Boolean,
    error: String?,
    defaultLastName: String,
    onAdd: (NewStudent, reset: () -> Unit) -> Unit,
) {
    var firstName by remember { mutableStateOf("") }
    var lastName by remember { mutableStateOf(defaultLastName) }
    var dob by remember { mutableStateOf<LocalDate?>(null) }
    var grade by remember { mutableStateOf("") }
    var school by remember { mutableStateOf("") }
    var level by remember { mutableStateOf("beginner") }
    var pickDate by remember { mutableStateOf(false) }

    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Text("Add a child", style = MaterialTheme.typography.titleMedium)
            Spacer(Modifier.height(8.dp))
            FormField(firstName, { firstName = it }, "First name")
            Spacer(Modifier.height(8.dp))
            FormField(lastName, { lastName = it }, "Last name")
            Spacer(Modifier.height(8.dp))
            OutlinedButton(onClick = { pickDate = true }, modifier = Modifier.fillMaxWidth().height(52.dp)) {
                Text(dob?.let { "Date of birth: $it" } ?: "Choose date of birth")
            }
            Spacer(Modifier.height(8.dp))
            FormField(grade, { grade = it }, "School grade (optional)")
            Spacer(Modifier.height(8.dp))
            FormField(school, { school = it }, "School (optional)")
            Spacer(Modifier.height(12.dp))
            Text("Quran recitation level", style = MaterialTheme.typography.labelLarge)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                LEVELS.forEach { l ->
                    FilterChip(selected = level == l, onClick = { level = l },
                        label = { Text(l.replaceFirstChar { it.uppercase() }) })
                }
            }
            InlineError(error)
            Spacer(Modifier.height(12.dp))
            PrimaryButton(
                "Add child",
                enabled = firstName.isNotBlank() && lastName.isNotBlank() && dob != null,
                loading = busy,
                onClick = {
                    onAdd(
                        NewStudent(firstName.trim(), lastName.trim(), dob.toString(), school.trim(), grade.trim(), level)
                    ) {
                        firstName = ""; dob = null; grade = ""; school = ""; level = "beginner"
                    }
                },
            )
        }
    }

    if (pickDate) {
        val now = LocalDate.now()
        val state = rememberDatePickerState(
            initialSelectedDateMillis = now.minusYears(8).atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli(),
            yearRange = (now.year - 25)..now.year,
        )
        DatePickerDialog(
            onDismissRequest = { pickDate = false },
            confirmButton = {
                TextButton(onClick = {
                    state.selectedDateMillis?.let { dob = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate() }
                    pickDate = false
                }) { Text("OK") }
            },
            dismissButton = { TextButton(onClick = { pickDate = false }) { Text("Cancel") } },
        ) { DatePicker(state = state) }
    }
}
