package com.example.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

private val ResQAILightColorScheme = lightColorScheme(
    primary = NavyPrimary,
    onPrimary = Color.White,
    primaryContainer = NavyContainer,
    onPrimaryContainer = OnNavyContainer,
    secondary = SlateBlue,
    onSecondary = Color.White,
    secondaryContainer = SlateContainer,
    onSecondaryContainer = NavyDeep,
    tertiary = EmergencyRed,
    onTertiary = Color.White,
    tertiaryContainer = EmergencyRedContainer,
    onTertiaryContainer = OnEmergencyRedContainer,
    error = EmergencyRed,
    onError = Color.White,
    errorContainer = EmergencyRedContainer,
    onErrorContainer = OnEmergencyRedContainer,
    background = LightBackground,
    onBackground = LightTextPrimary,
    surface = LightSurface,
    onSurface = LightTextPrimary,
    surfaceVariant = LightSurfaceVariant,
    onSurfaceVariant = LightTextSecondary,
    outline = LightOutline
)

private val ResQAIDarkColorScheme = darkColorScheme(
    primary = Color(0xFF8DB9F2),
    onPrimary = NavyDeep,
    primaryContainer = NavyPrimary,
    onPrimaryContainer = NavyContainer,
    secondary = Color(0xFFA7C4E8),
    onSecondary = NavyDeep,
    secondaryContainer = DarkSurfaceVariant,
    onSecondaryContainer = DarkTextPrimary,
    tertiary = Color(0xFFFF8A80),
    onTertiary = OnEmergencyRedContainer,
    tertiaryContainer = EmergencyRedDark,
    onTertiaryContainer = EmergencyRedContainer,
    error = Color(0xFFFCA5A5),
    onError = OnEmergencyRedContainer,
    errorContainer = EmergencyRedDark,
    onErrorContainer = EmergencyRedContainer,
    background = DarkBackground,
    onBackground = DarkTextPrimary,
    surface = DarkSurface,
    onSurface = DarkTextPrimary,
    surfaceVariant = DarkSurfaceVariant,
    onSurfaceVariant = DarkTextSecondary,
    outline = DarkOutline
)

val ResQAIShapes = Shapes(
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(20.dp),
    extraLarge = RoundedCornerShape(28.dp)
)

@Composable
fun ResQAITheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) ResQAIDarkColorScheme else ResQAILightColorScheme
    MaterialTheme(
        colorScheme = colorScheme,
        typography = ResQAITypography,
        shapes = ResQAIShapes,
        content = content
    )
}
