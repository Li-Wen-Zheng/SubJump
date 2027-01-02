package com.subjump.tablet.ui.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathBuilder
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

/**
 * Lightweight 24x24 linear vector icon set aligned with the desktop SubJump Chrome extension
 * (`extension/src/ui/icons.tsx`), replacing `material-icons-extended` (~30 MB DEX savings).
 */
object SubJumpIcons {
    private val strokeBrush = SolidColor(Color.White)

    private fun strokeIcon(
        name: String,
        strokeWidth: Float = 2f,
        block: PathBuilder.() -> Unit,
    ): ImageVector = ImageVector.Builder(
        name = name,
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            fill = null,
            stroke = strokeBrush,
            strokeLineWidth = strokeWidth,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
            pathBuilder = block,
        )
    }.build()

    private fun fillIcon(
        name: String,
        block: PathBuilder.() -> Unit,
    ): ImageVector = ImageVector.Builder(
        name = name,
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            fill = strokeBrush,
            stroke = strokeBrush,
            strokeLineWidth = 1.4f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
            pathBuilder = block,
        )
    }.build()

    val ArrowBack: ImageVector by lazy {
        strokeIcon("ArrowBack") {
            moveTo(19f, 12f); lineTo(5f, 12f)
            moveTo(12f, 19f); lineTo(5f, 12f); lineTo(12f, 5f)
        }
    }

    val Home: ImageVector by lazy {
        strokeIcon("Home") {
            moveTo(3f, 10.5f); lineTo(12f, 3f); lineTo(21f, 10.5f)
            moveTo(5f, 9.5f); lineTo(5f, 20f); lineTo(19f, 20f); lineTo(19f, 9.5f)
            moveTo(9.5f, 20f); lineTo(9.5f, 14f); lineTo(14.5f, 14f); lineTo(14.5f, 20f)
        }
    }

    val Refresh: ImageVector by lazy {
        strokeIcon("Refresh") {
            moveTo(21f, 12f)
            arcTo(9f, 9f, 0f, true, true, 18.36f, 5.64f)
            moveTo(21f, 3f); lineTo(21f, 8.5f); lineTo(15.5f, 8.5f)
        }
    }

    val PanelRight: ImageVector by lazy {
        strokeIcon("PanelRight") {
            moveTo(5f, 3f); lineTo(19f, 3f)
            arcTo(2f, 2f, 0f, false, true, 21f, 5f)
            lineTo(21f, 19f)
            arcTo(2f, 2f, 0f, false, true, 19f, 21f)
            lineTo(5f, 21f)
            arcTo(2f, 2f, 0f, false, true, 3f, 19f)
            lineTo(3f, 5f)
            arcTo(2f, 2f, 0f, false, true, 5f, 3f)
            moveTo(15f, 3f); lineTo(15f, 21f)
        }
    }

    val BookOpen: ImageVector by lazy {
        strokeIcon("BookOpen") {
            moveTo(2f, 4f); lineTo(8f, 4f)
            arcTo(4f, 4f, 0f, false, true, 12f, 8f)
            lineTo(12f, 20f)
            arcTo(3f, 3f, 0f, false, false, 9f, 17f)
            lineTo(2f, 17f); close()
            moveTo(22f, 4f); lineTo(16f, 4f)
            arcTo(4f, 4f, 0f, false, false, 12f, 8f)
            lineTo(12f, 20f)
            arcTo(3f, 3f, 0f, false, true, 15f, 17f)
            lineTo(22f, 17f); close()
        }
    }

    val Sliders: ImageVector by lazy {
        strokeIcon("Sliders") {
            moveTo(4f, 21f); lineTo(4f, 14f)
            moveTo(4f, 10f); lineTo(4f, 3f)
            moveTo(12f, 21f); lineTo(12f, 12f)
            moveTo(12f, 8f); lineTo(12f, 3f)
            moveTo(20f, 21f); lineTo(20f, 16f)
            moveTo(20f, 12f); lineTo(20f, 3f)
            moveTo(2f, 14f); lineTo(6f, 14f)
            moveTo(10f, 8f); lineTo(14f, 8f)
            moveTo(18f, 16f); lineTo(22f, 16f)
        }
    }

    val Settings: ImageVector by lazy {
        strokeIcon("Settings", strokeWidth = 1.85f) {
            // Centered inner hub circle at exact (12, 12), r = 3.0
            moveTo(15f, 12f)
            arcTo(3f, 3f, 0f, true, false, 9f, 12f)
            arcTo(3f, 3f, 0f, true, false, 15f, 12f)
            // Mathematically symmetric 8-tooth gear centered at exact (12, 12)
            moveTo(18.65f, 10.16f)
            lineTo(21.17f, 10.47f); lineTo(21.17f, 13.53f); lineTo(18.65f, 13.84f)
            lineTo(18.01f, 15.40f)
            lineTo(19.57f, 17.40f); lineTo(17.40f, 19.57f); lineTo(15.40f, 18.01f)
            lineTo(13.84f, 18.65f)
            lineTo(13.53f, 21.17f); lineTo(10.47f, 21.17f); lineTo(10.16f, 18.65f)
            lineTo(8.60f, 18.01f)
            lineTo(6.60f, 19.57f); lineTo(4.43f, 17.40f); lineTo(5.99f, 15.40f)
            lineTo(5.35f, 13.84f)
            lineTo(2.83f, 13.53f); lineTo(2.83f, 10.47f); lineTo(5.35f, 10.16f)
            lineTo(5.99f, 8.60f)
            lineTo(4.43f, 6.60f); lineTo(6.60f, 4.43f); lineTo(8.60f, 5.99f)
            lineTo(10.16f, 5.35f)
            lineTo(10.47f, 2.83f); lineTo(13.53f, 2.83f); lineTo(13.84f, 5.35f)
            lineTo(15.40f, 5.99f)
            lineTo(17.40f, 4.43f); lineTo(19.57f, 6.60f); lineTo(18.01f, 8.60f)
            close()
        }
    }

    val Prev: ImageVector by lazy {
        strokeIcon("Prev") {
            moveTo(19f, 20f); lineTo(9f, 12f); lineTo(19f, 4f); close()
            moveTo(5f, 19f); lineTo(5f, 5f)
        }
    }

    val Next: ImageVector by lazy {
        strokeIcon("Next") {
            moveTo(5f, 4f); lineTo(15f, 12f); lineTo(5f, 20f); close()
            moveTo(19f, 5f); lineTo(19f, 19f)
        }
    }

    val Play: ImageVector by lazy {
        fillIcon("Play") {
            moveTo(6.5f, 4f); lineTo(19.5f, 12f); lineTo(6.5f, 20f); close()
        }
    }

    val Pause: ImageVector by lazy {
        fillIcon("Pause") {
            moveTo(6f, 4.5f); lineTo(10f, 4.5f); lineTo(10f, 19.5f); lineTo(6f, 19.5f); close()
            moveTo(14f, 4.5f); lineTo(18f, 4.5f); lineTo(18f, 19.5f); lineTo(14f, 19.5f); close()
        }
    }

    val Replay: ImageVector by lazy {
        strokeIcon("Replay") {
            moveTo(3f, 12f)
            arcTo(9f, 9f, 0f, true, false, 5.64f, 5.64f)
            lineTo(3f, 8f)
            moveTo(3f, 3f); lineTo(3f, 8f); lineTo(8f, 8f)
        }
    }

    val Repeat: ImageVector by lazy {
        strokeIcon("Repeat") {
            moveTo(17f, 2f); lineTo(21f, 6f); lineTo(17f, 10f)
            moveTo(3f, 11f); lineTo(3f, 10f)
            arcTo(4f, 4f, 0f, false, true, 7f, 6f)
            lineTo(21f, 6f)
            moveTo(7f, 22f); lineTo(3f, 18f); lineTo(7f, 14f)
            moveTo(21f, 13f); lineTo(21f, 14f)
            arcTo(4f, 4f, 0f, false, true, 17f, 18f)
            lineTo(3f, 18f)
        }
    }

    val AutoPause: ImageVector by lazy {
        strokeIcon("AutoPause") {
            moveTo(12f, 21f)
            arcTo(9f, 9f, 0f, true, false, 12f, 3f)
            arcTo(9f, 9f, 0f, true, false, 12f, 21f)
            moveTo(10f, 9f); lineTo(10f, 15f)
            moveTo(14f, 9f); lineTo(14f, 15f)
        }
    }

    val Speed: ImageVector by lazy {
        strokeIcon("Speed") {
            moveTo(12f, 14f); lineTo(16f, 10f)
            moveTo(3.34f, 19f)
            arcTo(10f, 10f, 0f, true, true, 20.66f, 19f)
        }
    }

    val Translate: ImageVector by lazy {
        strokeIcon("Translate") {
            moveTo(5f, 8f); lineTo(11f, 14f)
            moveTo(4f, 14f); lineTo(10f, 8f); lineTo(12f, 5f)
            moveTo(2f, 5f); lineTo(14f, 5f)
            moveTo(7f, 2f); lineTo(8f, 2f)
            moveTo(22f, 22f); lineTo(17f, 12f); lineTo(12f, 22f)
            moveTo(14f, 18f); lineTo(20f, 18f)
        }
    }

    val Captions: ImageVector by lazy {
        strokeIcon("Captions") {
            moveTo(5f, 5f); lineTo(19f, 5f)
            arcTo(2f, 2f, 0f, false, true, 21f, 7f)
            lineTo(21f, 17f)
            arcTo(2f, 2f, 0f, false, true, 19f, 19f)
            lineTo(5f, 19f)
            arcTo(2f, 2f, 0f, false, true, 3f, 17f)
            lineTo(3f, 7f)
            arcTo(2f, 2f, 0f, false, true, 5f, 5f)
            moveTo(7f, 15f); lineTo(11f, 15f)
            moveTo(15f, 15f); lineTo(17f, 15f)
            moveTo(7f, 11f); lineTo(9f, 11f)
            moveTo(13f, 11f); lineTo(17f, 11f)
        }
    }

    val Search: ImageVector by lazy {
        strokeIcon("Search") {
            moveTo(11f, 19f)
            arcTo(8f, 8f, 0f, true, false, 11f, 3f)
            arcTo(8f, 8f, 0f, true, false, 11f, 19f)
            moveTo(21f, 21f); lineTo(16.65f, 16.65f)
        }
    }

    val Close: ImageVector by lazy {
        strokeIcon("Close") {
            moveTo(18f, 6f); lineTo(6f, 18f)
            moveTo(6f, 6f); lineTo(18f, 18f)
        }
    }

    val Check: ImageVector by lazy {
        strokeIcon("Check") {
            moveTo(20f, 6f); lineTo(9f, 17f); lineTo(4f, 12f)
        }
    }

    val CheckCircle: ImageVector by lazy {
        strokeIcon("CheckCircle") {
            moveTo(12f, 22f)
            arcTo(10f, 10f, 0f, true, false, 12f, 2f)
            arcTo(10f, 10f, 0f, true, false, 12f, 22f)
            moveTo(9f, 12f); lineTo(11f, 14f); lineTo(15.5f, 9.5f)
        }
    }

    val ErrorCircle: ImageVector by lazy {
        strokeIcon("ErrorCircle") {
            moveTo(12f, 22f)
            arcTo(10f, 10f, 0f, true, false, 12f, 2f)
            arcTo(10f, 10f, 0f, true, false, 12f, 22f)
            moveTo(12f, 8f); lineTo(12f, 12.5f)
            moveTo(12f, 16f); lineTo(12.01f, 16f)
        }
    }

    val Copy: ImageVector by lazy {
        strokeIcon("Copy") {
            moveTo(10f, 8f); lineTo(20f, 8f)
            arcTo(2f, 2f, 0f, false, true, 22f, 10f)
            lineTo(22f, 20f)
            arcTo(2f, 2f, 0f, false, true, 20f, 22f)
            lineTo(10f, 22f)
            arcTo(2f, 2f, 0f, false, true, 8f, 20f)
            lineTo(8f, 10f)
            arcTo(2f, 2f, 0f, false, true, 10f, 8f)
            moveTo(4f, 16f)
            arcTo(2f, 2f, 0f, false, true, 2f, 14f)
            lineTo(2f, 4f)
            arcTo(2f, 2f, 0f, false, true, 4f, 2f)
            lineTo(14f, 2f)
            arcTo(2f, 2f, 0f, false, true, 16f, 4f)
        }
    }

    val Sparkles: ImageVector by lazy {
        strokeIcon("Sparkles") {
            moveTo(12f, 3f); lineTo(13.8f, 8.2f); lineTo(19f, 10f)
            lineTo(13.8f, 11.8f); lineTo(12f, 17f); lineTo(10.2f, 11.8f)
            lineTo(5f, 10f); lineTo(10.2f, 8.2f); close()
            moveTo(19f, 15f); lineTo(19.7f, 17.3f); lineTo(22f, 18f)
            lineTo(19.7f, 18.7f); lineTo(19f, 21f); lineTo(18.3f, 18.7f)
            lineTo(16f, 18f); lineTo(18.3f, 17.3f); close()
        }
    }

    val TextSelect: ImageVector by lazy {
        strokeIcon("TextSelect") {
            moveTo(4f, 7f); lineTo(4f, 4f); lineTo(20f, 4f); lineTo(20f, 7f)
            moveTo(9f, 20f); lineTo(15f, 20f)
            moveTo(12f, 4f); lineTo(12f, 20f)
        }
    }

    val Locate: ImageVector by lazy {
        strokeIcon("Locate") {
            moveTo(12f, 19f)
            arcTo(7f, 7f, 0f, true, false, 12f, 5f)
            arcTo(7f, 7f, 0f, true, false, 12f, 19f)
            moveTo(12f, 2f); lineTo(12f, 5f)
            moveTo(12f, 19f); lineTo(12f, 22f)
            moveTo(2f, 12f); lineTo(5f, 12f)
            moveTo(19f, 12f); lineTo(22f, 12f)
            moveTo(12f, 12f); lineTo(12.01f, 12f)
        }
    }

    val Volume: ImageVector by lazy {
        strokeIcon("Volume") {
            moveTo(11f, 5f); lineTo(6f, 9f); lineTo(2f, 9f)
            lineTo(2f, 15f); lineTo(6f, 15f); lineTo(11f, 19f); close()
            moveTo(15.54f, 8.46f)
            arcTo(5f, 5f, 0f, false, true, 15.54f, 15.54f)
            moveTo(19.07f, 4.93f)
            arcTo(10f, 10f, 0f, false, true, 19.07f, 19.07f)
        }
    }

    val BookmarkAdd: ImageVector by lazy {
        strokeIcon("BookmarkAdd") {
            moveTo(6f, 3f); lineTo(18f, 3f); lineTo(18f, 21f)
            lineTo(12f, 17f); lineTo(6f, 21f); close()
            moveTo(12f, 8f); lineTo(12f, 14f)
            moveTo(9f, 11f); lineTo(15f, 11f)
        }
    }

    val BookmarkAdded: ImageVector by lazy {
        strokeIcon("BookmarkAdded") {
            moveTo(6f, 3f); lineTo(18f, 3f); lineTo(18f, 21f)
            lineTo(12f, 17f); lineTo(6f, 21f); close()
            moveTo(9.5f, 11f); lineTo(11.3f, 12.8f); lineTo(15f, 9f)
        }
    }

    val Cards: ImageVector by lazy {
        strokeIcon("Cards") {
            moveTo(6f, 5f); lineTo(18f, 5f)
            arcTo(2f, 2f, 0f, false, true, 20f, 7f)
            lineTo(20f, 19f)
            arcTo(2f, 2f, 0f, false, true, 18f, 21f)
            lineTo(6f, 21f)
            arcTo(2f, 2f, 0f, false, true, 4f, 19f)
            lineTo(4f, 7f)
            arcTo(2f, 2f, 0f, false, true, 6f, 5f)
            moveTo(8f, 2f); lineTo(16f, 2f)
        }
    }

    val ListView: ImageVector by lazy {
        strokeIcon("ListView") {
            moveTo(8f, 6f); lineTo(21f, 6f)
            moveTo(8f, 12f); lineTo(21f, 12f)
            moveTo(8f, 18f); lineTo(21f, 18f)
            moveTo(3f, 6f); lineTo(3.01f, 6f)
            moveTo(3f, 12f); lineTo(3.01f, 12f)
            moveTo(3f, 18f); lineTo(3.01f, 18f)
        }
    }

    val Add: ImageVector by lazy {
        strokeIcon("Add") {
            moveTo(12f, 5f); lineTo(12f, 19f)
            moveTo(5f, 12f); lineTo(19f, 12f)
        }
    }

    val ImportExport: ImageVector by lazy {
        strokeIcon("ImportExport") {
            moveTo(8f, 3f); lineTo(8f, 17f)
            moveTo(4f, 7f); lineTo(8f, 3f); lineTo(12f, 7f)
            moveTo(16f, 21f); lineTo(16f, 7f)
            moveTo(12f, 17f); lineTo(16f, 21f); lineTo(20f, 17f)
        }
    }

    val Flip: ImageVector by lazy {
        strokeIcon("Flip") {
            moveTo(3f, 12f)
            arcTo(9f, 9f, 0f, false, true, 18.36f, 5.64f)
            lineTo(21f, 8f)
            moveTo(21f, 3f); lineTo(21f, 8f); lineTo(16f, 8f)
            moveTo(21f, 12f)
            arcTo(9f, 9f, 0f, false, true, 5.64f, 18.36f)
            lineTo(3f, 16f)
            moveTo(3f, 21f); lineTo(3f, 16f); lineTo(8f, 16f)
        }
    }

    val PlayCircle: ImageVector by lazy {
        strokeIcon("PlayCircle") {
            moveTo(12f, 22f)
            arcTo(10f, 10f, 0f, true, false, 12f, 2f)
            arcTo(10f, 10f, 0f, true, false, 12f, 22f)
            moveTo(10f, 8.5f); lineTo(16f, 12f); lineTo(10f, 15.5f); close()
        }
    }

    val Trash: ImageVector by lazy {
        strokeIcon("Trash") {
            moveTo(3f, 6f); lineTo(21f, 6f)
            moveTo(8f, 6f); lineTo(8f, 4f); lineTo(16f, 4f); lineTo(16f, 6f)
            moveTo(19f, 6f); lineTo(18f, 20f); lineTo(6f, 20f); lineTo(5f, 6f)
            moveTo(10f, 11f); lineTo(10f, 16f)
            moveTo(14f, 11f); lineTo(14f, 16f)
        }
    }

    val Eye: ImageVector by lazy {
        strokeIcon("Eye") {
            moveTo(2f, 12f)
            curveTo(4.5f, 7f, 8f, 5f, 12f, 5f)
            curveTo(16f, 5f, 19.5f, 7f, 22f, 12f)
            curveTo(19.5f, 17f, 16f, 19f, 12f, 19f)
            curveTo(8f, 19f, 4.5f, 17f, 2f, 12f)
            moveTo(12f, 15f)
            arcTo(3f, 3f, 0f, true, false, 12f, 9f)
            arcTo(3f, 3f, 0f, true, false, 12f, 15f)
        }
    }

    val EyeOff: ImageVector by lazy {
        strokeIcon("EyeOff") {
            moveTo(3f, 3f); lineTo(21f, 21f)
            moveTo(10.58f, 10.58f)
            arcTo(2f, 2f, 0f, false, false, 13.42f, 13.42f)
            moveTo(9.88f, 5.1f)
            curveTo(10.57f, 5.03f, 11.28f, 5f, 12f, 5f)
            curveTo(16f, 5f, 19.5f, 7f, 22f, 12f)
            curveTo(21.1f, 13.8f, 20f, 15.2f, 18.7f, 16.3f)
            moveTo(6.6f, 6.6f)
            curveTo(4.7f, 7.9f, 3.2f, 9.7f, 2f, 12f)
            curveTo(4.5f, 17f, 8f, 19f, 12f, 19f)
            curveTo(13.6f, 19f, 15.1f, 18.6f, 16.5f, 17.9f)
        }
    }

    val Subscriptions: ImageVector by lazy {
        strokeIcon("Subscriptions") {
            moveTo(7f, 3f); lineTo(17f, 3f)
            moveTo(5f, 7f); lineTo(19f, 7f)
            moveTo(5f, 11f); lineTo(19f, 11f)
            arcTo(2f, 2f, 0f, false, true, 21f, 13f)
            lineTo(21f, 19f)
            arcTo(2f, 2f, 0f, false, true, 19f, 21f)
            lineTo(5f, 21f)
            arcTo(2f, 2f, 0f, false, true, 3f, 19f)
            lineTo(3f, 13f)
            arcTo(2f, 2f, 0f, false, true, 5f, 11f)
            moveTo(10.5f, 14f); lineTo(15f, 16f); lineTo(10.5f, 18f); close()
        }
    }

    val History: ImageVector by lazy {
        strokeIcon("History") {
            moveTo(3f, 12f)
            arcTo(9f, 9f, 0f, true, false, 5.64f, 5.64f)
            lineTo(3f, 8f)
            moveTo(3f, 3f); lineTo(3f, 8f); lineTo(8f, 8f)
            moveTo(12f, 7.5f); lineTo(12f, 12f); lineTo(15f, 14f)
        }
    }

    val WatchLater: ImageVector by lazy {
        strokeIcon("WatchLater") {
            moveTo(12f, 21f)
            arcTo(9f, 9f, 0f, true, false, 12f, 3f)
            arcTo(9f, 9f, 0f, true, false, 12f, 21f)
            moveTo(12f, 7f); lineTo(12f, 12f); lineTo(15.5f, 13.5f)
        }
    }

    val User: ImageVector by lazy {
        strokeIcon("User") {
            moveTo(12f, 11f)
            arcTo(4f, 4f, 0f, true, false, 12f, 3f)
            arcTo(4f, 4f, 0f, true, false, 12f, 11f)
            moveTo(4f, 20f)
            curveTo(4f, 16.5f, 7.5f, 14.5f, 12f, 14.5f)
            curveTo(16.5f, 14.5f, 20f, 16.5f, 20f, 20f)
        }
    }

    val Palette: ImageVector by lazy {
        strokeIcon("Palette") {
            moveTo(12f, 2f)
            arcTo(10f, 10f, 0f, false, false, 2f, 12f)
            arcTo(10f, 10f, 0f, false, false, 12f, 22f)
            arcTo(2.5f, 2.5f, 0f, false, false, 14.5f, 19.5f)
            curveTo(14.5f, 18.8f, 14.2f, 18.3f, 13.8f, 17.8f)
            curveTo(13.4f, 17.4f, 13.2f, 16.9f, 13.2f, 16.4f)
            arcTo(2.5f, 2.5f, 0f, false, true, 15.7f, 13.9f)
            lineTo(18.5f, 13.9f)
            arcTo(3.5f, 3.5f, 0f, false, false, 22f, 10.4f)
            curveTo(22f, 5.76f, 17.52f, 2f, 12f, 2f)
            moveTo(7.5f, 10.5f); lineTo(7.51f, 10.5f)
            moveTo(10.5f, 7.2f); lineTo(10.51f, 7.2f)
            moveTo(15f, 7.5f); lineTo(15.01f, 7.5f)
            moveTo(6.8f, 14.5f); lineTo(6.81f, 14.5f)
        }
    }

    val SwapHoriz: ImageVector by lazy {
        strokeIcon("SwapHoriz") {
            moveTo(17f, 4f); lineTo(21f, 8f); lineTo(17f, 12f)
            moveTo(3f, 8f); lineTo(21f, 8f)
            moveTo(7f, 20f); lineTo(3f, 16f); lineTo(7f, 12f)
            moveTo(21f, 16f); lineTo(3f, 16f)
        }
    }

    val Link: ImageVector by lazy {
        strokeIcon("Link") {
            moveTo(10f, 13f)
            arcTo(5f, 5f, 0f, false, false, 17.54f, 13.54f)
            lineTo(20.54f, 10.54f)
            arcTo(5f, 5f, 0f, false, false, 13.47f, 3.47f)
            lineTo(11.75f, 5.18f)
            moveTo(14f, 11f)
            arcTo(5f, 5f, 0f, false, false, 6.46f, 10.46f)
            lineTo(3.46f, 13.46f)
            arcTo(5f, 5f, 0f, false, false, 10.53f, 20.53f)
            lineTo(12.24f, 18.82f)
        }
    }

    val Layers: ImageVector by lazy {
        strokeIcon("Layers") {
            moveTo(12f, 2f); lineTo(2f, 7f); lineTo(12f, 12f); lineTo(22f, 7f); close()
            moveTo(2f, 17f); lineTo(12f, 22f); lineTo(22f, 17f)
            moveTo(2f, 12f); lineTo(12f, 17f); lineTo(22f, 12f)
        }
    }

    val Zap: ImageVector by lazy {
        strokeIcon("Zap") {
            moveTo(13f, 2f); lineTo(3f, 14f); lineTo(12f, 14f)
            lineTo(11f, 22f); lineTo(21f, 10f); lineTo(12f, 10f); close()
        }
    }

    val Keyboard: ImageVector by lazy {
        strokeIcon("Keyboard") {
            moveTo(4f, 6f); lineTo(20f, 6f)
            arcTo(2f, 2f, 0f, false, true, 22f, 8f)
            lineTo(22f, 16f)
            arcTo(2f, 2f, 0f, false, true, 20f, 18f)
            lineTo(4f, 18f)
            arcTo(2f, 2f, 0f, false, true, 2f, 16f)
            lineTo(2f, 8f)
            arcTo(2f, 2f, 0f, false, true, 4f, 6f)
            moveTo(6f, 10f); lineTo(6.01f, 10f)
            moveTo(10f, 10f); lineTo(10.01f, 10f)
            moveTo(14f, 10f); lineTo(14.01f, 10f)
            moveTo(18f, 10f); lineTo(18.01f, 10f)
            moveTo(8f, 14f); lineTo(16f, 14f)
        }
    }

    val Move: ImageVector by lazy {
        strokeIcon("Move") {
            moveTo(5f, 9f); lineTo(2f, 12f); lineTo(5f, 15f)
            moveTo(9f, 5f); lineTo(12f, 2f); lineTo(15f, 5f)
            moveTo(15f, 19f); lineTo(12f, 22f); lineTo(9f, 19f)
            moveTo(19f, 9f); lineTo(22f, 12f); lineTo(19f, 15f)
            moveTo(2f, 12f); lineTo(22f, 12f)
            moveTo(12f, 2f); lineTo(12f, 22f)
        }
    }

    val ResizeCorner: ImageVector by lazy {
        strokeIcon("ResizeCorner", strokeWidth = 1.85f) {
            moveTo(20f, 11f); lineTo(11f, 20f)
            moveTo(20f, 16.5f); lineTo(16.5f, 20f)
        }
    }

    val Mic: ImageVector by lazy {
        strokeIcon("Mic") {
            moveTo(12f, 2f)
            arcTo(3f, 3f, 0f, false, true, 15f, 5f)
            lineTo(15f, 11f)
            arcTo(3f, 3f, 0f, false, true, 9f, 11f)
            lineTo(9f, 5f)
            arcTo(3f, 3f, 0f, false, true, 12f, 2f)
            moveTo(19f, 10f); lineTo(19f, 11f)
            arcTo(7f, 7f, 0f, false, true, 5f, 11f)
            lineTo(5f, 10f)
            moveTo(12f, 18f); lineTo(12f, 22f)
            moveTo(8f, 22f); lineTo(16f, 22f)
        }
    }

    val Stop: ImageVector by lazy {
        fillIcon("Stop") {
            moveTo(6f, 6f); lineTo(18f, 6f); lineTo(18f, 18f); lineTo(6f, 18f); close()
        }
    }

    val Headphones: ImageVector by lazy {
        strokeIcon("Headphones") {
            moveTo(3f, 18f); lineTo(3f, 12f)
            arcTo(9f, 9f, 0f, false, true, 21f, 12f)
            lineTo(21f, 18f)
            moveTo(21f, 19f)
            arcTo(2f, 2f, 0f, false, true, 19f, 21f)
            lineTo(18f, 21f)
            arcTo(2f, 2f, 0f, false, true, 16f, 19f)
            lineTo(16f, 16f)
            arcTo(2f, 2f, 0f, false, true, 18f, 14f)
            lineTo(21f, 14f); close()
            moveTo(3f, 19f)
            arcTo(2f, 2f, 0f, false, false, 5f, 21f)
            lineTo(6f, 21f)
            arcTo(2f, 2f, 0f, false, false, 8f, 19f)
            lineTo(8f, 16f)
            arcTo(2f, 2f, 0f, false, false, 6f, 14f)
            lineTo(3f, 14f); close()
        }
    }

    val Download: ImageVector by lazy {
        strokeIcon("Download") {
            moveTo(21f, 15f); lineTo(21f, 19f)
            arcTo(2f, 2f, 0f, false, true, 19f, 21f)
            lineTo(5f, 21f)
            arcTo(2f, 2f, 0f, false, true, 3f, 19f)
            lineTo(3f, 15f)
            moveTo(7f, 10f); lineTo(12f, 15f); lineTo(17f, 10f)
            moveTo(12f, 15f); lineTo(12f, 3f)
        }
    }

    val Upload: ImageVector by lazy {
        strokeIcon("Upload") {
            moveTo(21f, 15f); lineTo(21f, 19f)
            arcTo(2f, 2f, 0f, false, true, 19f, 21f)
            lineTo(5f, 21f)
            arcTo(2f, 2f, 0f, false, true, 3f, 19f)
            lineTo(3f, 15f)
            moveTo(17f, 8f); lineTo(12f, 3f); lineTo(7f, 8f)
            moveTo(12f, 3f); lineTo(12f, 15f)
        }
    }
}
