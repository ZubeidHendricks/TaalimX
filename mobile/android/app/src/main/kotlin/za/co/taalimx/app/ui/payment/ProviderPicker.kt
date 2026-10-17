package za.co.taalimx.app.ui.payment

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CreditCard
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItem
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.foundation.clickable
import androidx.compose.ui.unit.dp
import za.co.taalimx.app.data.model.Provider
import za.co.taalimx.app.ui.common.InlineError

/** Loads providers with [load] and lets the parent pick one. */
@Composable
fun ProviderPickerDialog(
    title: String,
    load: suspend () -> Result<List<Provider>>,
    busy: Boolean,
    error: String?,
    onPick: (Provider) -> Unit,
    onDismiss: () -> Unit,
) {
    var providers by remember { mutableStateOf<List<Provider>?>(null) }
    var loadError by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) {
        load().onSuccess { providers = it }.onFailure { loadError = it.message }
    }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column {
                when {
                    busy || (providers == null && loadError == null) ->
                        CircularProgressIndicator(Modifier.padding(16.dp))
                    loadError != null -> InlineError(loadError)
                    providers.isNullOrEmpty() -> Text("No payment methods are available right now.")
                    else -> providers!!.forEach { p ->
                        ListItem(
                            headlineContent = { Text(p.label) },
                            leadingContent = { Icon(Icons.Outlined.CreditCard, contentDescription = null) },
                            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp).clickable { onPick(p) },
                        )
                    }
                }
                InlineError(error)
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}
