package dev.roadguard.hybrid.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val Amber = Color(0xFFF59E0B)
val Emerald = Color(0xFF10B981)
val Sky = Color(0xFF38BDF8)
val Slate900 = Color(0xFF0F172A)
val Slate800 = Color(0xFF1E293B)
val Slate400 = Color(0xFF94A3B8)
val Fuchsia = Color(0xFFE879F9)
val Red = Color(0xFFEF4444)

val SeverityColors = listOf(
    Color(0xFF22C55E), Color(0xFF84CC16), Color(0xFFEAB308), Color(0xFFF97316), Color(0xFFEF4444),
)

@Composable
fun RoadGuardTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = Amber,
            secondary = Emerald,
            tertiary = Sky,
            background = Color(0xFF020617),
            surface = Slate900,
            surfaceVariant = Slate800,
        ),
        content = content,
    )
}
