package za.co.taalimx.app.ui.classroom

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CallEnd
import androidx.compose.material.icons.filled.Cameraswitch
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.filled.VideocamOff
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import io.livekit.android.compose.local.RoomScope
import io.livekit.android.compose.state.rememberConnectionState
import io.livekit.android.compose.state.rememberLocalMedia
import io.livekit.android.compose.state.rememberTracks
import io.livekit.android.compose.ui.VideoTrackView
import io.livekit.android.room.Room
import io.livekit.android.room.participant.LocalParticipant
import io.livekit.android.room.track.Track
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import za.co.taalimx.app.data.TaalimXRepository
import za.co.taalimx.app.data.api.ApiException
import za.co.taalimx.app.data.model.JoinResponse
import za.co.taalimx.app.ui.common.ErrorBox
import za.co.taalimx.app.ui.common.LoadState
import za.co.taalimx.app.ui.common.LoadingBox
import za.co.taalimx.app.ui.common.LocalAppContainer
import za.co.taalimx.app.util.formatDateTime

class ClassroomViewModel(private val repo: TaalimXRepository, private val classId: Int) : ViewModel() {
    private val _join = MutableStateFlow<LoadState<JoinResponse>>(LoadState.Loading)
    val join: StateFlow<LoadState<JoinResponse>> = _join.asStateFlow()

    fun requestToken() = viewModelScope.launch {
        _join.value = LoadState.Loading
        _join.value = repo.joinClass(classId).fold(
            { LoadState.Data(it) },
            { e -> LoadState.Error(friendlyJoinError(e)) },
        )
    }

    private fun friendlyJoinError(e: Throwable): String {
        val api = e as? ApiException ?: return e.message ?: "Could not join the classroom"
        return when (api.status) {
            503 -> "Online classrooms aren't switched on yet. Please contact TaalimX."
            409 -> {
                val opens = (api.body?.get("opensAt") as? kotlinx.serialization.json.JsonPrimitive)?.content
                if (opens != null && api.message.contains("opens")) "${api.message}. It opens at ${formatDateTime(opens)}."
                else api.message
            }
            else -> api.message
        }
    }
}

@Composable
fun ClassroomScreen(classId: Int, onLeave: () -> Unit) {
    val container = LocalAppContainer.current
    val vm: ClassroomViewModel = viewModel(key = "classroom-$classId") { ClassroomViewModel(container.repository, classId) }
    val join by vm.join.collectAsState()
    val context = LocalContext.current
    // Leave button and LiveKit's disconnect callback can both fire: navigate back only once
    var left by remember { mutableStateOf(false) }
    val leaveOnce = { if (!left) { left = true; onLeave() } }

    fun granted(p: String) = ContextCompat.checkSelfPermission(context, p) == PackageManager.PERMISSION_GRANTED
    var permissionsAsked by remember { mutableStateOf(false) }
    var camOk by remember { mutableStateOf(granted(Manifest.permission.CAMERA)) }
    var micOk by remember { mutableStateOf(granted(Manifest.permission.RECORD_AUDIO)) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        camOk = result[Manifest.permission.CAMERA] == true
        micOk = result[Manifest.permission.RECORD_AUDIO] == true
        permissionsAsked = true
    }

    LaunchedEffect(Unit) {
        if (camOk && micOk) permissionsAsked = true
        else launcher.launch(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO))
    }
    LaunchedEffect(permissionsAsked) { if (permissionsAsked) vm.requestToken() }

    Box(Modifier.fillMaxSize().background(Color(0xFF0B0F0D))) {
        when (val s = join) {
            LoadState.Loading -> LoadingBox()
            is LoadState.Error -> ErrorBox(s.message, onRetry = leaveOnce)
            is LoadState.Data -> RoomScope(
                url = s.value.url,
                token = s.value.token,
                audio = micOk,
                video = camOk,
                connect = true,
                onDisconnected = { leaveOnce() },
            ) { room ->
                ClassroomContent(s.value, room, camOk, micOk, leaveOnce)
            }
        }
    }
}

// rememberLocalMedia is marked @Beta in livekit-android-compose-components
@OptIn(io.livekit.android.annotations.Beta::class)
@Composable
private fun ClassroomContent(join: JoinResponse, room: Room, camOk: Boolean, micOk: Boolean, onLeave: () -> Unit) {
    val scope = rememberCoroutineScope()
    val connection by rememberConnectionState(room)
    val tracks by rememberTracks(sources = listOf(Track.Source.CAMERA), usePlaceholders = setOf(Track.Source.CAMERA), passedRoom = room)
    val media = rememberLocalMedia(room)
    val local = tracks.firstOrNull { it.participant is LocalParticipant }
    val remote = tracks.firstOrNull { it.participant !is LocalParticipant }
    val other = if (join.role == "teacher") join.classInfo.studentName else join.classInfo.teacherName

    Column(Modifier.fillMaxSize()) {
        Column(Modifier.padding(16.dp)) {
            Text(join.classInfo.subject, style = MaterialTheme.typography.titleLarge, color = Color.White)
            Text(
                when (connection) {
                    Room.State.CONNECTED -> if (remote == null) "Waiting for $other to join…" else "In class with $other"
                    Room.State.RECONNECTING -> "Reconnecting…"
                    Room.State.CONNECTING -> "Connecting…"
                    else -> "Disconnected"
                },
                color = Color(0xFFB8C7C0),
            )
        }
        Box(Modifier.weight(1f).fillMaxWidth().padding(horizontal = 12.dp)) {
            // Remote participant fills the stage; local preview floats in the corner
            Box(
                Modifier.fillMaxSize().clip(RoundedCornerShape(16.dp)).background(Color(0xFF1B2420)),
                contentAlignment = Alignment.Center,
            ) {
                if (remote?.publication != null) {
                    VideoTrackView(trackReference = remote, modifier = Modifier.fillMaxSize(), room = room)
                } else {
                    Text(
                        if (remote != null) "$other's camera is off" else "$other isn't here yet",
                        color = Color.White, textAlign = TextAlign.Center,
                    )
                }
            }
            if (local?.publication != null && media.isCameraEnabled) {
                VideoTrackView(
                    trackReference = local,
                    modifier = Modifier.align(Alignment.BottomEnd).padding(12.dp).width(110.dp).aspectRatio(3f / 4f)
                        .clip(RoundedCornerShape(12.dp)),
                    room = room,
                    mirror = true,
                )
            }
        }
        Row(
            Modifier.fillMaxWidth().padding(20.dp),
            horizontalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterHorizontally),
        ) {
            ControlButton(
                icon = if (media.isMicrophoneEnabled) Icons.Filled.Mic else Icons.Filled.MicOff,
                label = if (media.isMicrophoneEnabled) "Mute microphone" else "Unmute microphone",
                enabled = micOk,
            ) { scope.launch { media.setMicrophoneEnabled(!media.isMicrophoneEnabled) } }
            ControlButton(
                icon = if (media.isCameraEnabled) Icons.Filled.Videocam else Icons.Filled.VideocamOff,
                label = if (media.isCameraEnabled) "Turn camera off" else "Turn camera on",
                enabled = camOk,
            ) { scope.launch { media.setCameraEnabled(!media.isCameraEnabled) } }
            ControlButton(Icons.Filled.Cameraswitch, "Switch camera", enabled = camOk && media.isCameraEnabled) {
                media.switchCamera()
            }
            ControlButton(Icons.Filled.CallEnd, "Leave class", danger = true) {
                room.disconnect()
                onLeave()
            }
        }
        if (!camOk || !micOk) {
            Text(
                "Camera or microphone permission is off. Enable it in Settings to be seen or heard.",
                color = Color(0xFFFFD27A), modifier = Modifier.padding(start = 16.dp, end = 16.dp, bottom = 12.dp),
            )
        }
        Spacer(Modifier.height(8.dp))
    }
}

@Composable
private fun ControlButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    enabled: Boolean = true,
    danger: Boolean = false,
    onClick: () -> Unit,
) {
    FilledIconButton(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.size(56.dp),
        shape = CircleShape,
        colors = IconButtonDefaults.filledIconButtonColors(
            containerColor = if (danger) Color(0xFFD93F3F) else Color(0xFF2C3833),
            contentColor = Color.White,
        ),
    ) { Icon(icon, contentDescription = label) }
}
