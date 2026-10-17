package za.co.taalimx.app.ui.notifications

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.MarkEmailUnread
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import za.co.taalimx.app.ui.common.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import za.co.taalimx.app.data.model.NotificationItem
import za.co.taalimx.app.data.model.NotificationPrefs
import za.co.taalimx.app.data.model.NotificationPrefsUpdate
import za.co.taalimx.app.ui.common.EmptyBox
import za.co.taalimx.app.ui.common.ErrorBox
import za.co.taalimx.app.ui.common.FormField
import za.co.taalimx.app.ui.common.InlineError
import za.co.taalimx.app.ui.common.LocalAppContainer
import za.co.taalimx.app.ui.common.PrimaryButton
import za.co.taalimx.app.ui.common.SkeletonList
import za.co.taalimx.app.ui.common.gentleSpring
import za.co.taalimx.app.ui.common.rememberHaptics
import za.co.taalimx.app.ui.common.snappySpring
import za.co.taalimx.app.util.formatDateTime

/** Polls the unread count about once a minute while the app is in the foreground. */
@Composable
fun UnreadPoller() {
    val repo = LocalAppContainer.current.repository
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                repo.refreshUnread()
                delay(60_000)
            }
        }
    }
}

@Composable
fun NotificationBell(onClick: () -> Unit) {
    val unread by LocalAppContainer.current.repository.unread.collectAsState()
    IconButton(
        onClick = onClick,
        modifier = Modifier.semantics {
            contentDescription = if (unread > 0) "Notifications, $unread unread" else "Notifications"
        },
    ) {
        BadgedBox(badge = {
            AnimatedVisibility(unread > 0, enter = scaleIn(snappySpring()), exit = scaleOut(gentleSpring())) {
                Badge {
                    // New count slides in from below
                    AnimatedContent(unread, transitionSpec = {
                        slideInVertically(snappySpring()) { it } togetherWith slideOutVertically(gentleSpring()) { -it }
                    }, label = "badge") { n -> Text(if (n > 99) "99+" else "$n") }
                }
            }
        }) {
            Icon(Icons.Outlined.Notifications, contentDescription = null)
        }
    }
}

/** "Confirm your email" banner, shown until the address is verified. */
@Composable
fun VerifyEmailBanner() {
    val repo = LocalAppContainer.current.repository
    val verified by repo.emailVerified.collectAsState()
    val scope = rememberCoroutineScope()
    var sent by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { if (verified == null) repo.refreshMe() }

    AnimatedVisibility(verified == false, enter = expandVertically(gentleSpring()) + fadeIn(), exit = shrinkVertically(gentleSpring()) + fadeOut()) {
        Card(
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer),
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp).animateContentSize(gentleSpring()),
        ) {
            Row(Modifier.padding(start = 16.dp, end = 8.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.MarkEmailUnread, contentDescription = null)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text("Confirm your email", style = MaterialTheme.typography.titleSmall)
                    Text(
                        error ?: if (sent) "Sent. Check your inbox for the link." else "So we can send lesson reminders and receipts.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                if (!sent) {
                    TextButton(enabled = !busy, onClick = {
                        busy = true
                        error = null
                        scope.launch {
                            repo.resendVerification()
                                .onSuccess { sent = true }
                                .onFailure { error = it.message }
                            busy = false
                        }
                    }) { Text("Resend") }
                } else {
                    TextButton(onClick = { scope.launch { repo.refreshMe() } }) { Text("I've confirmed") }
                }
            }
        }
    }
}

// ---------- Inbox ----------

@Composable
fun InboxScreen(onOpenLink: (String) -> Unit, onPreferences: () -> Unit) {
    val repo = LocalAppContainer.current.repository
    val scope = rememberCoroutineScope()
    var items by remember { mutableStateOf<List<NotificationItem>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var attempt by remember { mutableStateOf(0) }
    LaunchedEffect(attempt) {
        error = null
        repo.notifications().onSuccess { items = it.items }.onFailure { error = it.message }
    }

    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Notifications", style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f))
            val anyUnread = items?.any { it.readAt == null } == true
            AnimatedVisibility(anyUnread, enter = fadeIn(), exit = fadeOut()) {
                TextButton(onClick = {
                    scope.launch {
                        repo.markAllRead().onSuccess {
                            items = items?.map { it.copy(readAt = it.readAt ?: "now") }
                        }
                    }
                }) { Text("Mark all read") }
            }
            TextButton(onClick = onPreferences) { Text("Settings") }
        }
        val list = items
        when {
            error != null && list == null -> ErrorBox(error!!, onRetry = { attempt++ })
            list == null -> SkeletonList()
            list.isEmpty() -> EmptyBox("You're all caught up", "Booking updates, reminders and payouts show up here.")
            else -> LazyColumn(Modifier.fillMaxSize()) {
                items(list, key = { it.id }) { n ->
                    NotificationRow(n, modifier = Modifier.animateItem(fadeInSpec = null, fadeOutSpec = null, placementSpec = gentleSpring())) {
                        if (n.readAt == null) {
                            items = items?.map { if (it.id == n.id) it.copy(readAt = "now") else it }
                            scope.launch { repo.markRead(n.id) }
                        }
                        n.link?.let(onOpenLink)
                    }
                    HorizontalDivider()
                }
            }
        }
    }
}

@Composable
private fun NotificationRow(n: NotificationItem, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val unread = n.readAt == null
    Row(
        modifier.fillMaxWidth().clickable(onClick = onClick).padding(16.dp),
        verticalAlignment = Alignment.Top,
    ) {
        val dot by androidx.compose.animation.core.animateFloatAsState(if (unread) 1f else 0f, snappySpring(), label = "dot")
        Box(
            Modifier.padding(top = 6.dp).size(8.dp)
                .graphicsLayer { scaleX = dot; scaleY = dot; alpha = dot }
                .background(MaterialTheme.colorScheme.primary, CircleShape)
        )
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(n.title, style = MaterialTheme.typography.titleSmall,
                fontWeight = if (unread) FontWeight.SemiBold else FontWeight.Normal)
            Spacer(Modifier.height(2.dp))
            Text(n.body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(4.dp))
            Text(formatDateTime(n.createdAt), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.outline)
        }
    }
}

/** Maps a web path from a notification to an in-app route, or null if the app has no such screen. */
fun notificationRoute(link: String, role: String): String? {
    val path = link.substringBefore('?').trimEnd('/')
    Regex("^/classroom/(\\d+)$").find(path)?.let { return "classroom/${it.groupValues[1]}" }
    return when (role) {
        "parent" -> when (path) {
            "/parent/classes", "/parent/dashboard" -> "classes"
            "/parent/payment-methods" -> "cards"
            else -> null
        }
        "teacher" -> when (path) {
            "/teacher/classes", "/teacher/dashboard" -> "classes"
            "/teacher/payouts", "/teacher/earnings" -> "wallet"
            else -> null
        }
        else -> null
    }
}

// ---------- Preferences ----------

@Composable
fun NotificationPrefsScreen(onSaved: () -> Unit) {
    val repo = LocalAppContainer.current.repository
    val scope = rememberCoroutineScope()
    val haptics = rememberHaptics()
    var loaded by remember { mutableStateOf<NotificationPrefs?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var email by remember { mutableStateOf(true) }
    var reminders by remember { mutableStateOf(true) }
    var whatsapp by remember { mutableStateOf(false) }
    var number by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    var attempt by remember { mutableStateOf(0) }
    LaunchedEffect(attempt) {
        repo.notificationPrefs().onSuccess {
            loaded = it
            email = it.emailEnabled
            reminders = it.remindersEnabled
            whatsapp = it.whatsappEnabled
            number = it.whatsappNumber.orEmpty()
        }.onFailure { error = it.message }
    }
    val prefs = loaded
    if (prefs == null) {
        if (error != null) ErrorBox(error!!, onRetry = { error = null; attempt++ }) else SkeletonList(3)
        return
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        Text("Notification settings", style = MaterialTheme.typography.headlineSmall)
        Spacer(Modifier.height(16.dp))
        PrefRow("Email", "Bookings, receipts and payouts by email", email) { haptics.tick(); email = it }
        PrefRow("Lesson reminders", "A day before and an hour before each lesson", reminders) { haptics.tick(); reminders = it }
        Column(Modifier.animateContentSize(gentleSpring())) {
            PrefRow(
                "WhatsApp",
                if (prefs.whatsappAvailable) "Get the same updates on WhatsApp" else "Save your number now; WhatsApp messages are switching on soon",
                whatsapp,
            ) { haptics.tick(); whatsapp = it }
            if (whatsapp) {
                FormField(number, { number = it }, "WhatsApp number", keyboardType = KeyboardType.Phone,
                    supportingText = if (number.isBlank() || hasCountryCode(number)) "Include your country code, e.g. +61 412 345 678"
                    else "Start with + and your country code, e.g. +61 412 345 678")
            }
        }
        InlineError(error)
        Spacer(Modifier.height(24.dp))
        PrimaryButton("Save", loading = saving, enabled = !whatsapp || hasCountryCode(number), onClick = {
            saving = true
            error = null
            scope.launch {
                repo.saveNotificationPrefs(
                    NotificationPrefsUpdate(
                        emailEnabled = email, remindersEnabled = reminders, whatsappEnabled = whatsapp,
                        whatsappNumber = if (whatsapp) number.trim() else prefs.whatsappNumber,
                    )
                ).onSuccess {
                    haptics.confirm()
                    onSaved()
                }.onFailure {
                    haptics.reject()
                    error = it.message
                }
                saving = false
            }
        })
    }
}

@Composable
private fun PrefRow(title: String, subtitle: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable { onChange(!checked) }.padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

/** WhatsApp numbers must be international: "+" then the country code. */
private fun hasCountryCode(number: String): Boolean =
    number.trim().startsWith("+") && number.count(Char::isDigit) >= 8
