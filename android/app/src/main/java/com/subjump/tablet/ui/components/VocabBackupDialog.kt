package com.subjump.tablet.ui.components

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.subjump.tablet.ui.theme.SubJumpColors
import com.subjump.tablet.ui.theme.SubJumpIcons
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Vocabulary backup & migration dialog backed by Android Storage Access Framework (SAF)
 * for large/cross-device JSON & Anki TSV files, with clipboard copy/paste as quick fallback.
 */
@Composable
fun VocabBackupDialog(
    exportedJson: String,
    exportedAnkiTsv: String,
    onDismiss: () -> Unit,
    onStatusMessage: (String) -> Unit,
    onImport: (String) -> Unit,
) {
    val context = LocalContext.current
    var importText by remember { mutableStateOf("") }
    var copied by remember { mutableStateOf(false) }

    val dateTag = remember {
        SimpleDateFormat("yyyyMMdd", Locale.US).format(Date())
    }

    val exportJsonLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("application/json"),
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        runCatching {
            context.contentResolver.openOutputStream(uri)?.use { out ->
                out.write(exportedJson.toByteArray(Charsets.UTF_8))
            } ?: error("无法打开写入流")
        }.onSuccess {
            onStatusMessage("已导出词库 JSON 文件（含记忆曲线进度）")
        }.onFailure { err ->
            onStatusMessage("导出 JSON 失败：${err.message}")
        }
    }

    val exportAnkiLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("text/tab-separated-values"),
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        runCatching {
            context.contentResolver.openOutputStream(uri)?.use { out ->
                out.write(exportedAnkiTsv.toByteArray(Charsets.UTF_8))
            } ?: error("无法打开写入流")
        }.onSuccess {
            onStatusMessage("已导出 Anki 制表符文件（.tsv）")
        }.onFailure { err ->
            onStatusMessage("导出 Anki 文件失败：${err.message}")
        }
    }

    val importJsonLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        runCatching {
            context.contentResolver.openInputStream(uri)?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
                ?: error("无法读取所选文件")
        }.onSuccess { content ->
            onImport(content)
            onDismiss()
        }.onFailure { err ->
            onStatusMessage("读取文件失败：${err.message}")
        }
    }

    val clipboardSafe = exportedJson.toByteArray(Charsets.UTF_8).size <= 450_000

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = SubJumpColors.SurfaceElevated,
        shape = RoundedCornerShape(16.dp),
        title = {
            Text("词库备份与导入导出", color = SubJumpColors.TextPrimary, fontWeight = FontWeight.Bold)
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "推荐使用系统文件保存或导入，不受剪贴板大小限制，方便跨设备同步或导入 Anki。",
                    color = SubJumpColors.TextSecondary,
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Button(
                        onClick = { exportJsonLauncher.launch("subjump-vocab-$dateTag.json") },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = SubJumpColors.Accent,
                            contentColor = SubJumpColors.AccentOn,
                        ),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(SubJumpIcons.Download, null, modifier = Modifier.size(15.dp))
                        Spacer(modifier = Modifier.width(5.dp))
                        Text("导出 JSON", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                    }

                    OutlinedButton(
                        onClick = { importJsonLauncher.launch(arrayOf("application/json", "text/plain", "*/*")) },
                        border = BorderStroke(1.dp, SubJumpColors.AccentBorder),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(SubJumpIcons.Upload, null, tint = SubJumpColors.Accent, modifier = Modifier.size(15.dp))
                        Spacer(modifier = Modifier.width(5.dp))
                        Text("从文件导入", color = SubJumpColors.Accent, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedButton(
                        onClick = { exportAnkiLauncher.launch("subjump-anki-$dateTag.tsv") },
                        border = BorderStroke(1.dp, SubJumpColors.BorderStrong),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Text("导出 Anki (.tsv)", color = SubJumpColors.TextPrimary, fontSize = 12.sp)
                    }

                    OutlinedButton(
                        onClick = {
                            if (!clipboardSafe) {
                                onStatusMessage("词库较大，请使用「导出 JSON」保存到文件")
                                return@OutlinedButton
                            }
                            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                            cm.setPrimaryClip(ClipData.newPlainText("SubJump Vocab", exportedJson))
                            copied = true
                            onStatusMessage("已复制全部词库 JSON（含记忆曲线进度）")
                        },
                        border = BorderStroke(1.dp, if (copied) SubJumpColors.Accent else SubJumpColors.BorderStrong),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(SubJumpIcons.Copy, null, tint = SubJumpColors.Accent, modifier = Modifier.size(14.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(if (copied) "已复制" else "复制 JSON", color = SubJumpColors.TextPrimary, fontSize = 12.sp)
                    }
                }

                HorizontalDivider(thickness = 0.5.dp, color = SubJumpColors.Border)

                OutlinedTextField(
                    value = importText,
                    onValueChange = { importText = it },
                    label = { Text("或直接粘贴 JSON 数组导入") },
                    minLines = 3,
                    maxLines = 5,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { onImport(importText) },
                enabled = importText.isNotBlank(),
                colors = ButtonDefaults.buttonColors(
                    containerColor = SubJumpColors.Accent,
                    contentColor = SubJumpColors.AccentOn,
                ),
            ) {
                Text("粘贴导入", fontWeight = FontWeight.SemiBold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("关闭", color = SubJumpColors.TextSecondary)
            }
        },
    )
}
