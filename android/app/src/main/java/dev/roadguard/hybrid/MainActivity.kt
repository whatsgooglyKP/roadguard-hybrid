package dev.roadguard.hybrid

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.viewmodel.compose.viewModel
import dev.roadguard.hybrid.ui.FieldReportScreen
import dev.roadguard.hybrid.ui.FieldViewModel
import dev.roadguard.hybrid.ui.RoadGuardTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            RoadGuardTheme {
                val vm: FieldViewModel = viewModel()
                FieldReportScreen(vm)
            }
        }
    }
}
