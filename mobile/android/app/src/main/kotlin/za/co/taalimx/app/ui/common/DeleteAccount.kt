package za.co.taalimx.app.ui.common

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import za.co.taalimx.app.data.model.DeletionCheck


/** "Delete account" link for the Account screen; deletes the account and signs out. */
@Composable
fun DeleteAccountButton() {
    var open by remember { mutableStateOf(false) }
    TextButton(
        onClick = { open = true },
        modifier = Modifier.fillMaxWidth(),
        colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
    ) { Text("Delete account") }
    if (open) DeleteAccountDialog(onDismiss = { open = false })
}

@Composable
private fun DeleteAccountDialog(onDismiss: () -> Unit) {
    val repo = LocalAppContainer.current.repository
    val scope = rememberCoroutineScope()
    var check by remember { mutableStateOf<DeletionCheck?>(null) }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        repo.deletionCheck().onSuccess { check = it }.onFailure { error = it.message }
    }

    val canDelete = check?.canDelete == true
    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text("Delete your account?") },
        text = {
            Column {
                Text(
                    "This removes your name, contact details, saved cards and any children’s profiles, and you " +
                        "won’t be able to sign in again. Records of past classes and payments are kept without your " +
                        "personal details. This can’t be undone.",
                    style = MaterialTheme.typography.bodyMedium,
                )
                Spacer(Modifier.height(16.dp))
                when {
                    check == null && error == null -> CircularProgressIndicator()
                    check != null && !canDelete -> Text(
                        check?.reason ?: "Your account can’t be deleted right now.",
                        color = MaterialTheme.colorScheme.error,
                    )
                    canDelete -> FormField(password, { password = it; error = null }, "Password", password = true)
                }
                error?.let {
                    Spacer(Modifier.height(8.dp))
                    Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                }
            }
        },
        confirmButton = {
            if (canDelete) {
                TextButton(
                    enabled = password.isNotEmpty() && !busy,
                    colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
                    onClick = {
                        busy = true
                        error = null
                        scope.launch {
                            // On success the repository signs out, which takes the app back to sign-in.
                            repo.deleteAccount(password).onFailure { error = it.message }
                            busy = false
                        }
                    },
                ) { Text(if (busy) "Deleting…" else "Delete my account") }
            }
        },
        dismissButton = {
            TextButton(enabled = !busy, onClick = onDismiss) { Text(if (canDelete) "Cancel" else "Close") }
        },
    )
}
