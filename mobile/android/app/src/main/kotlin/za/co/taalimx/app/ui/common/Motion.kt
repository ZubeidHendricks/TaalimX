package za.co.taalimx.app.ui.common

import android.os.Build
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.View
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.SpringSpec
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import za.co.taalimx.app.ui.theme.Gold
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random

// ---------- Springs (never linear for UI movement) ----------

/** Buttons, chips, badges: quick with a little bounce. */
fun <T> snappySpring(): SpringSpec<T> = spring(dampingRatio = 0.65f, stiffness = Spring.StiffnessMediumLow)

/** Layout and content changes: settles without overshoot. */
fun <T> gentleSpring(): SpringSpec<T> = spring(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = Spring.StiffnessLow)

/** True when the user turned animations off (Developer options / accessibility "Remove animations"). */
@Composable
fun rememberReducedMotion(): Boolean {
    val context = LocalContext.current
    return remember {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
}

/** Shrinks slightly while pressed and springs back, like a physical button. */
fun Modifier.pressScale(interaction: MutableInteractionSource): Modifier = composed {
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed) 0.96f else 1f, snappySpring(), label = "press")
    graphicsLayer { scaleX = scale; scaleY = scale }
}

// ---------- Haptics ----------

class Haptics(private val view: View) {
    /** Selecting a chip, toggling a switch. */
    fun tick() = view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)

    /** A booking or save went through. */
    fun confirm() = view.performHapticFeedback(
        if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
    )

    /** Something was rejected (slot taken, validation). */
    fun reject() = view.performHapticFeedback(
        if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
    )
}

@Composable
fun rememberHaptics(): Haptics {
    val view = LocalView.current
    return remember(view) { Haptics(view) }
}

// ---------- Progress (goal gradient: "2 of 3 done") ----------

@Composable
fun StepProgress(done: Int, total: Int, label: String, modifier: Modifier = Modifier) {
    val fraction by animateFloatAsState(
        if (total == 0) 0f else done.toFloat() / total, gentleSpring(), label = "steps",
    )
    Column(modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, style = MaterialTheme.typography.titleSmall)
            Text(
                if (done >= total) "All done" else "$done of $total done",
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.primary,
            )
        }
        Spacer(Modifier.height(8.dp))
        LinearProgressIndicator(
            progress = { fraction },
            modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)),
            drawStopIndicator = {},
        )
    }
}

// ---------- Skeleton loading ----------

@Composable
fun ShimmerBlock(modifier: Modifier = Modifier) {
    val base = MaterialTheme.colorScheme.surfaceVariant
    val reduced = rememberReducedMotion()
    if (reduced) {
        Box(modifier.clip(RoundedCornerShape(8.dp)).background(base))
        return
    }
    val transition = rememberInfiniteTransition(label = "shimmer")
    val x by transition.animateFloat(
        initialValue = -1f, targetValue = 2f,
        // a sweep across the block: constant speed is right here, it's not UI movement
        animationSpec = infiniteRepeatable(tween(1200, easing = LinearEasing), RepeatMode.Restart),
        label = "shimmer-x",
    )
    val highlight = MaterialTheme.colorScheme.surface.copy(alpha = 0.6f)
    Canvas(modifier.clip(RoundedCornerShape(8.dp))) {
        drawRect(base)
        drawRect(
            Brush.linearGradient(
                listOf(Color.Transparent, highlight, Color.Transparent),
                start = Offset(size.width * x - size.width / 2, 0f),
                end = Offset(size.width * x + size.width / 2, size.height),
            )
        )
    }
}

/** Placeholder rows shaped like list cards. */
@Composable
fun SkeletonList(rows: Int = 4, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().padding(16.dp).semantics { contentDescription = "Loading" }, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        repeat(rows) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ShimmerBlock(Modifier.fillMaxWidth(0.6f).height(18.dp))
                ShimmerBlock(Modifier.fillMaxWidth().height(14.dp))
                ShimmerBlock(Modifier.fillMaxWidth(0.4f).height(14.dp))
            }
        }
    }
}

// ---------- Success moment (peak-end) ----------

/** Circle springs in, then the tick draws itself. */
@Composable
fun AnimatedCheck(modifier: Modifier = Modifier.size(96.dp)) {
    val reduced = rememberReducedMotion()
    val circle = remember { Animatable(if (reduced) 1f else 0f) }
    val tick = remember { Animatable(if (reduced) 1f else 0f) }
    LaunchedEffect(Unit) {
        if (reduced) return@LaunchedEffect
        circle.animateTo(1f, spring(dampingRatio = 0.5f, stiffness = Spring.StiffnessLow))
    }
    LaunchedEffect(Unit) {
        if (reduced) return@LaunchedEffect
        kotlinx.coroutines.delay(180)
        tick.animateTo(1f, spring(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = Spring.StiffnessMediumLow))
    }
    val fill = MaterialTheme.colorScheme.primary
    val onFill = MaterialTheme.colorScheme.onPrimary
    Canvas(modifier) {
        val r = size.minDimension / 2 * circle.value
        drawCircle(fill, radius = r)
        val path = Path().apply {
            moveTo(size.width * 0.28f, size.height * 0.52f)
            lineTo(size.width * 0.44f, size.height * 0.67f)
            lineTo(size.width * 0.73f, size.height * 0.36f)
        }
        val measure = PathMeasure().apply { setPath(path, false) }
        val partial = Path()
        measure.getSegment(0f, measure.length * tick.value, partial, true)
        drawPath(partial, onFill, style = Stroke(width = size.minDimension * 0.08f, cap = StrokeCap.Round))
    }
}

private class Particle(
    val angle: Float, val speed: Float, val spin: Float, val size: Float, val color: Color, val drift: Float,
)

/** One burst of confetti from the top-centre. Pure Canvas: no animation library. */
@Composable
fun ConfettiBurst(modifier: Modifier = Modifier, count: Int = 70) {
    if (rememberReducedMotion()) return
    val colors = listOf(MaterialTheme.colorScheme.primary, Gold, MaterialTheme.colorScheme.tertiary,
        MaterialTheme.colorScheme.primaryContainer, MaterialTheme.colorScheme.secondary)
    val particles = remember {
        List(count) {
            Particle(
                // mostly upwards, fanned out
                angle = (-90f + Random.nextFloat() * 140f - 70f) * (Math.PI / 180).toFloat(),
                speed = 900f + Random.nextFloat() * 900f,
                spin = Random.nextFloat() * 720f - 360f,
                size = 8f + Random.nextFloat() * 10f,
                color = colors[it % colors.size],
                drift = Random.nextFloat() * 60f - 30f,
            )
        }
    }
    // Simulation clock (seconds). Physics drives the motion, so the clock itself runs linearly.
    val clock = remember { Animatable(0f) }
    LaunchedEffect(Unit) { clock.animateTo(2.2f, tween(2200, easing = LinearEasing)) }
    Canvas(modifier.fillMaxSize()) {
        val t = clock.value
        val gravity = 1800f
        val origin = Offset(size.width / 2, size.height * 0.32f)
        particles.forEach { p ->
            val x = origin.x + cos(p.angle) * p.speed * t * 0.55f + p.drift * t
            val y = origin.y + sin(p.angle) * p.speed * t * 0.55f + 0.5f * gravity * t * t * 0.45f
            val alpha = (1f - (t / 2.2f)).coerceIn(0f, 1f)
            if (alpha <= 0f || y > size.height) return@forEach
            rotate(p.spin * t, pivot = Offset(x, y)) {
                drawRect(p.color.copy(alpha = alpha), topLeft = Offset(x - p.size / 2, y - p.size / 4), size = Size(p.size, p.size / 2))
            }
        }
    }
}

/** Full-screen "it worked" moment with one primary action. */
@Composable
fun SuccessScreen(
    title: String,
    body: String,
    primaryLabel: String,
    onPrimary: () -> Unit,
    secondaryLabel: String? = null,
    onSecondary: (() -> Unit)? = null,
) {
    val haptics = rememberHaptics()
    LaunchedEffect(Unit) { haptics.confirm() }
    val enter = remember { Animatable(0f) }
    LaunchedEffect(Unit) { enter.animateTo(1f, gentleSpring()) }
    Box(Modifier.fillMaxSize()) {
        Column(
            Modifier.fillMaxSize().padding(32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            AnimatedCheck()
            Spacer(Modifier.height(24.dp))
            Column(
                Modifier.graphicsLayer { alpha = enter.value; translationY = (1f - enter.value) * 40f },
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(title, style = MaterialTheme.typography.headlineMedium, textAlign = TextAlign.Center,
                    modifier = Modifier.semantics { heading() })
                Spacer(Modifier.height(8.dp))
                Text(body, style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(32.dp))
                PrimaryButton(primaryLabel, onClick = onPrimary)
                if (secondaryLabel != null && onSecondary != null) {
                    TextButton(onClick = onSecondary) { Text(secondaryLabel) }
                }
            }
        }
        ConfettiBurst()
    }
}
