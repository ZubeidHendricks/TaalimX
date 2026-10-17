package za.co.taalimx.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Brand tokens, matching the web app's CSS variables
/** Warm paper, hsl(40 33% 97%). */
val Paper = Color(0xFFFAF8F5)
/** Ink green, hsl(163 64% 20%). */
val InkGreen = Color(0xFF125441)
/** Saffron gold, hsl(38 72% 50%) — accents only, used sparingly. */
val Saffron = Color(0xFFDB9824)
/** Ink text, hsl(30 12% 10%). */
val Ink = Color(0xFF1D1A16)
/** Hairline border, hsl(36 20% 87%). */
val Hairline = Color(0xFFE4DFD7)

/** Kept for existing callers (confetti). */
val Gold = Saffron

private val Light = lightColorScheme(
    primary = InkGreen,
    onPrimary = Color.White,
    // soft success
    primaryContainer = Color(0xFFDDEFE7),
    onPrimaryContainer = Color(0xFF0B3A2C),
    secondary = Color(0xFF9A6610),
    onSecondary = Color.White,
    // soft warning
    secondaryContainer = Color(0xFFFBEFD6),
    onSecondaryContainer = Color(0xFF5A3E06),
    tertiary = Saffron,
    onTertiary = Ink,
    background = Paper,
    onBackground = Ink,
    surface = Paper,
    onSurface = Ink,
    surfaceVariant = Color(0xFFF1EDE6),
    onSurfaceVariant = Color(0xFF6B635A),
    surfaceContainerLowest = Color.White,
    surfaceContainerLow = Color(0xFFFFFEFC),
    surfaceContainer = Color(0xFFF6F3EE),
    surfaceContainerHigh = Color(0xFFF1EDE6),
    // Cards sit on paper as white sheets
    surfaceContainerHighest = Color.White,
    outline = Color(0xFFC9C1B5),
    outlineVariant = Hairline,
    // soft destructive
    error = Color(0xFFB42318),
    onError = Color.White,
    errorContainer = Color(0xFFFBE8E6),
    onErrorContainer = Color(0xFF7A1A12),
)

private val Dark = darkColorScheme(
    primary = Color(0xFF7DD3B2),
    onPrimary = Color(0xFF00382A),
    primaryContainer = Color(0xFF0E4334),
    onPrimaryContainer = Color(0xFFCDEFE1),
    secondary = Color(0xFFE8B04C),
    onSecondary = Color(0xFF2B1F00),
    secondaryContainer = Color(0xFF4A3510),
    onSecondaryContainer = Color(0xFFFBE7C0),
    tertiary = Saffron,
    background = Color(0xFF141210),
    onBackground = Color(0xFFEDE8E0),
    surface = Color(0xFF141210),
    onSurface = Color(0xFFEDE8E0),
    surfaceVariant = Color(0xFF2A2622),
    onSurfaceVariant = Color(0xFFB8AFA4),
    surfaceContainerLowest = Color(0xFF0F0D0B),
    surfaceContainerLow = Color(0xFF1A1815),
    surfaceContainer = Color(0xFF1E1B18),
    surfaceContainerHigh = Color(0xFF24211D),
    surfaceContainerHighest = Color(0xFF1C1A17),
    outline = Color(0xFF5A534B),
    outlineVariant = Color(0xFF3A352F),
    error = Color(0xFFF2B8B0),
    errorContainer = Color(0xFF5C1A13),
    onErrorContainer = Color(0xFFFBE8E6),
)

/** Big headings use a serif display face (system serif, no extra font files). */
private val Display = FontFamily.Serif

private val AppTypography = Typography(
    displaySmall = TextStyle(fontFamily = Display, fontSize = 34.sp, fontWeight = FontWeight.Medium, lineHeight = 40.sp, letterSpacing = (-0.5).sp),
    headlineLarge = TextStyle(fontFamily = Display, fontSize = 30.sp, fontWeight = FontWeight.Medium, lineHeight = 36.sp, letterSpacing = (-0.4).sp),
    headlineMedium = TextStyle(fontFamily = Display, fontSize = 26.sp, fontWeight = FontWeight.Medium, lineHeight = 32.sp, letterSpacing = (-0.3).sp),
    headlineSmall = TextStyle(fontFamily = Display, fontSize = 22.sp, fontWeight = FontWeight.Medium, lineHeight = 28.sp, letterSpacing = (-0.2).sp),
    titleLarge = TextStyle(fontSize = 20.sp, fontWeight = FontWeight.SemiBold, lineHeight = 26.sp),
    titleMedium = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold, lineHeight = 22.sp),
    bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 24.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
    labelLarge = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Medium),
)

/** 16dp cards (medium); buttons and chips stay pill-shaped via Material's full shape. */
private val AppShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(20.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

@Composable
fun TaalimXTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (isSystemInDarkTheme()) Dark else Light,
        typography = AppTypography,
        shapes = AppShapes,
        content = content,
    )
}
