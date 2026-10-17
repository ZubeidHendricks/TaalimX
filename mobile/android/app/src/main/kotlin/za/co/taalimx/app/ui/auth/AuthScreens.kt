package za.co.taalimx.app.ui.auth

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import za.co.taalimx.app.ui.common.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import za.co.taalimx.app.data.model.RegisterRequest
import za.co.taalimx.app.ui.common.FormField
import za.co.taalimx.app.ui.common.InlineError
import za.co.taalimx.app.ui.common.LocalAppContainer
import za.co.taalimx.app.ui.common.PrimaryButton
import za.co.taalimx.app.ui.common.gentleSpring
import za.co.taalimx.app.ui.common.rememberHaptics

@Composable
private fun AuthHeader(title: String, subtitle: String) {
    Text("TaalimX", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
    Spacer(Modifier.height(24.dp))
    Text(title, style = MaterialTheme.typography.headlineMedium, modifier = Modifier.semantics { heading() })
    Spacer(Modifier.height(4.dp))
    Text(subtitle, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    Spacer(Modifier.height(24.dp))
}

/** Signing in updates the session in TokenStore; the root reacts and routes by role. */
@Composable
fun LoginScreen(onRegister: () -> Unit, onForgot: () -> Unit) {
    val container = LocalAppContainer.current
    val repo = container.repository
    val expired by container.tokenStore.expired.collectAsState()
    val scope = rememberCoroutineScope()
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(24.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        AuthHeader("Welcome back", "Sign in to manage lessons, payments and classes.")
        AnimatedVisibility(expired && error == null) {
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer),
                modifier = Modifier.fillMaxWidth().padding(bottom = 16.dp),
            ) {
                Text(
                    "You've been signed out. Please sign in again.",
                    Modifier.padding(12.dp), style = MaterialTheme.typography.bodyMedium,
                )
            }
        }
        FormField(email, { email = it }, "Email", keyboardType = KeyboardType.Email)
        Spacer(Modifier.height(12.dp))
        FormField(password, { password = it }, "Password", password = true)
        TextButton(onClick = onForgot, modifier = Modifier.align(Alignment.End)) { Text("Forgot password?") }
        InlineError(error)
        Spacer(Modifier.height(8.dp))
        PrimaryButton(
            "Sign in",
            enabled = email.isNotBlank() && password.isNotBlank(),
            loading = loading,
            onClick = {
                loading = true
                error = null
                scope.launch {
                    repo.login(email, password).onFailure { error = it.message }
                    loading = false
                }
            },
        )
        Spacer(Modifier.height(8.dp))
        TextButton(onClick = onRegister, modifier = Modifier.fillMaxWidth()) {
            Text("New to TaalimX? Create an account")
        }
    }
}

@Composable
fun RegisterScreen(onBack: () -> Unit) {
    val repo = LocalAppContainer.current.repository
    val scope = rememberCoroutineScope()
    var role by remember { mutableStateOf("parent") }
    var firstName by remember { mutableStateOf("") }
    var lastName by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val valid = firstName.isNotBlank() && lastName.isNotBlank() && phone.isNotBlank() &&
        email.contains("@") && password.length >= 8

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(24.dp)) {
        AuthHeader("Create your account", "Parents book lessons for their children. Teachers apply to teach.")
        Text("I am a", style = MaterialTheme.typography.labelLarge)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = role == "parent", onClick = { role = "parent" }, label = { Text("Parent") })
            FilterChip(selected = role == "teacher", onClick = { role = "teacher" }, label = { Text("Teacher") })
        }
        Spacer(Modifier.height(12.dp))
        FormField(firstName, { firstName = it }, "First name")
        Spacer(Modifier.height(8.dp))
        FormField(lastName, { lastName = it }, "Last name")
        Spacer(Modifier.height(8.dp))
        FormField(phone, { phone = it }, "Phone number", keyboardType = KeyboardType.Phone)
        Spacer(Modifier.height(8.dp))
        FormField(email, { email = it }, "Email", keyboardType = KeyboardType.Email)
        Spacer(Modifier.height(8.dp))
        FormField(password, { password = it }, "Password", password = true, supportingText = "At least 8 characters")
        if (role == "teacher") {
            Spacer(Modifier.height(8.dp))
            Text(
                "After signing up, finish your application (ID, police clearance, CV) on the TaalimX website. " +
                    "You can start teaching once approved.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        InlineError(error)
        Spacer(Modifier.height(16.dp))
        PrimaryButton("Create account", enabled = valid, loading = loading, onClick = {
            loading = true
            error = null
            scope.launch {
                repo.register(
                    RegisterRequest(email.trim(), password, role, firstName.trim(), lastName.trim(), phone.trim())
                ).onFailure { error = it.message }
                loading = false
            }
        })
        TextButton(onClick = onBack, modifier = Modifier.fillMaxWidth()) { Text("I already have an account") }
    }
}

/** Sends the reset email. The link opens the website, where the new password is chosen. */
@Composable
fun ForgotPasswordScreen(onBack: () -> Unit) {
    val repo = LocalAppContainer.current.repository
    val scope = rememberCoroutineScope()
    val haptics = rememberHaptics()
    var email by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var sentMessage by remember { mutableStateOf<String?>(null) }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(24.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        AnimatedContent(sentMessage, transitionSpec = {
            (fadeIn(gentleSpring()) + slideInVertically(gentleSpring()) { it / 6 }) togetherWith fadeOut(gentleSpring())
        }, label = "forgot") { sent ->
            Column {
                if (sent == null) {
                    AuthHeader("Reset your password", "Enter your account email and we'll send you a link to choose a new password.")
                    FormField(email, { email = it }, "Email", keyboardType = KeyboardType.Email)
                    InlineError(error)
                    Spacer(Modifier.height(16.dp))
                    PrimaryButton("Send reset link", enabled = email.contains("@"), loading = loading, onClick = {
                        loading = true
                        error = null
                        scope.launch {
                            repo.forgotPassword(email)
                                .onSuccess { haptics.confirm(); sentMessage = it.message ?: "Check your email for a reset link." }
                                .onFailure { haptics.reject(); error = it.message }
                            loading = false
                        }
                    })
                } else {
                    AuthHeader("Check your email", sent)
                    Text(
                        "The link is valid for 1 hour and opens the TaalimX website. After choosing a new password, sign in here.",
                        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Spacer(Modifier.height(24.dp))
                    PrimaryButton("Back to sign in", onClick = onBack)
                }
            }
        }
        if (sentMessage == null) {
            TextButton(onClick = onBack, modifier = Modifier.fillMaxWidth()) { Text("Back to sign in") }
        }
    }
}
