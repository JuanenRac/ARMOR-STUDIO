/**
 * What the console says when it does not know: something that could not be read or is old, an order that did not go through, an export that may be short, a menu that failed to draw.
 * One row per phrase: English, Spanish, German, French, Italian, Japanese, Chinese; Portuguese is below.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { cataloguesFromRows, type Row, type RowCatalogues } from "./catalogueRows";

const ROWS: Record<string, Row> = {
  rs_read_failed: ["It could not be read from the server. Nothing can be saved here until it has been read.", "No se ha podido leer del servidor. Aquí no se puede guardar nada hasta leerlo.", "Es konnte nicht vom Server gelesen werden. Hier kann nichts gespeichert werden, bevor es gelesen ist.", "La lecture depuis le serveur a échoué. Rien ne peut être enregistré ici avant qu'elle réussisse.", "Non è stato possibile leggerlo dal server. Qui non si può salvare nulla finché non viene letto.", "サーバーから読み取れませんでした。読み取れるまで、ここでは何も保存できません。", "无法从服务器读取。读取成功之前，此处无法保存任何内容。"],
  rs_retry: ["Read again", "Volver a leer", "Erneut lesen", "Relire", "Rileggi", "再読み込み", "重新读取"],
  al_reading: ["Reading the alarms…", "Leyendo las alarmas…", "Alarme werden gelesen…", "Lecture des alarmes…", "Lettura degli allarmi…", "アラームを読み込んでいます…", "正在读取警报…"],
  al_unread: ["The alarms could not be read", "No se han podido leer las alarmas", "Die Alarme konnten nicht gelesen werden", "Impossible de lire les alarmes", "Impossibile leggere gli allarmi", "アラームを読み取れませんでした", "无法读取警报"],
  al_unread_help: ["What is happening right now is not known. Check the connection with the server.", "No se sabe lo que está pasando ahora mismo. Comprueba la conexión con el servidor.", "Was gerade geschieht, ist nicht bekannt. Prüfen Sie die Verbindung zum Server.", "On ignore ce qui se passe en ce moment. Vérifiez la connexion avec le serveur.", "Non si sa cosa stia succedendo in questo momento. Controlla il collegamento con il server.", "現在の状況は分かりません。サーバーとの接続を確認してください。", "当前情况未知。请检查与服务器的连接。"],
  al_stale: ["The server stopped answering: this is what was read at {0}.", "El servidor ha dejado de responder: esto es lo que se leyó a las {0}.", "Der Server antwortet nicht mehr: Dies wurde um {0} gelesen.", "Le serveur ne répond plus : voici ce qui a été lu à {0}.", "Il server non risponde più: questo è quanto letto alle {0}.", "サーバーが応答しなくなりました。これは {0} に読み取った内容です。", "服务器已停止响应：以下是 {0} 读取到的内容。"],
  ack_failed: ["It was not acknowledged. {0}", "No se ha reconocido. {0}", "Nicht bestätigt. {0}", "L'alarme n'a pas été acquittée. {0}", "Non è stato confermato. {0}", "確認できませんでした。{0}", "未能确认。{0}"],
  his_export_partial: ["The server only hands out its latest events: older stored ones would be erased too and are not in the export.", "El servidor solo entrega sus últimos eventos: los guardados más antiguos también se borrarían y no están en la exportación.", "Der Server gibt nur seine neuesten Ereignisse heraus: ältere gespeicherte würden ebenfalls gelöscht und fehlen im Export.", "Le serveur ne fournit que ses derniers événements : les plus anciens seraient aussi effacés et ne figurent pas dans l'export.", "Il server consegna solo gli eventi più recenti: anche quelli più vecchi verrebbero cancellati e non sono nell'esportazione.", "サーバーが返すのは最近のイベントだけです。それより古い保存分も削除されますが、書き出しには含まれません。", "服务器只提供最近的事件：更早保存的事件也会被删除，且不在导出文件中。"],
  apm_changed_elsewhere: ["The modes were saved somewhere else while you were editing. Your changes are kept here, and saving them is refused until you take the saved ones.", "Los modos se han guardado desde otro sitio mientras editabas. Tus cambios siguen aquí, y guardarlos se rechazará hasta que cojas los guardados.", "Die Modi wurden anderswo gespeichert, während Sie bearbeitet haben. Ihre Änderungen bleiben hier; das Speichern wird abgelehnt, bis Sie die gespeicherten übernehmen.", "Les modes ont été enregistrés ailleurs pendant votre modification. Vos changements restent ici, et leur enregistrement est refusé tant que vous ne reprenez pas la version enregistrée.", "Le modalità sono state salvate altrove mentre le modificavi. Le tue modifiche restano qui e il salvataggio viene rifiutato finché non prendi quelle salvate.", "編集中に別の場所でモードが保存されました。あなたの変更はここに残っていますが、保存済みの内容を取り込むまで保存は拒否されます。", "您编辑期间，模式已在别处保存。您的更改仍保留在此，在载入已保存的版本之前，保存会被拒绝。"],
  apm_take_saved: ["Drop my changes and take the saved ones", "Descartar mis cambios y coger los guardados", "Meine Änderungen verwerfen und die gespeicherten übernehmen", "Abandonner mes changements et reprendre la version enregistrée", "Scarta le mie modifiche e prendi quelle salvate", "自分の変更を破棄して保存済みの内容を取り込む", "放弃我的更改并载入已保存的版本"],
  dev_url_saved: ["Saved (not shown)", "Guardada (no se muestra)", "Gespeichert (nicht angezeigt)", "Enregistrée (non affichée)", "Salvato (non mostrato)", "保存済み（非表示）", "已保存（不显示）"],
  dev_url_drop_confirm: ["This device has command addresses that the server does not show. Saving these commands removes the ones you have not typed again. Continue?", "Este dispositivo tiene direcciones de orden que el servidor no muestra. Al guardar estas órdenes se borran las que no hayas vuelto a escribir. ¿Continuar?", "Dieses Gerät hat Befehlsadressen, die der Server nicht anzeigt. Beim Speichern dieser Befehle werden die nicht erneut eingegebenen entfernt. Fortfahren?", "Cet appareil a des adresses de commande que le serveur n'affiche pas. Enregistrer ces commandes supprime celles que vous n'avez pas saisies à nouveau. Continuer ?", "Questo dispositivo ha indirizzi di comando che il server non mostra. Salvando questi comandi si rimuovono quelli non riscritti. Continuare?", "このデバイスには、サーバーが表示しないコマンドアドレスがあります。このコマンドを保存すると、入力し直していないアドレスは削除されます。続けますか？", "此设备有服务器不显示的命令地址。保存这些命令会删除您未重新输入的地址。是否继续？"],
  radar_stale: ["No answer from the server for {0} s: the targets are old and are not drawn.", "El servidor no responde desde hace {0} s: los blancos son viejos y no se dibujan.", "Seit {0} s keine Antwort vom Server: Die Ziele sind veraltet und werden nicht gezeichnet.", "Aucune réponse du serveur depuis {0} s : les cibles sont anciennes et ne sont pas dessinées.", "Nessuna risposta dal server da {0} s: i bersagli sono vecchi e non vengono disegnati.", "サーバーから {0} 秒間応答がありません。対象の情報は古いため表示しません。", "服务器已 {0} 秒无响应：目标数据已过时，不再绘制。"],
  api_code_camera_changed: ["The camera was changed while it was being searched. Search again.", "La cámara se ha cambiado mientras se buscaba. Vuelve a buscar.", "Die Kamera wurde während der Suche geändert. Bitte erneut suchen.", "La caméra a été modifiée pendant la recherche. Relancez la recherche.", "La telecamera è stata modificata durante la ricerca. Cerca di nuovo.", "検索中にカメラの設定が変更されました。もう一度検索してください。", "搜索期间摄像头已被修改。请重新搜索。"],
  audit_unreadable: ["Lines of the audit trail that could not be read and are missing here: {0}.", "Líneas del registro de auditoría que no se han podido leer y faltan aquí: {0}.", "Zeilen des Prüfprotokolls, die nicht gelesen werden konnten und hier fehlen: {0}.", "Lignes du journal d'audit illisibles et absentes ici : {0}.", "Righe del registro di controllo illeggibili e mancanti qui: {0}.", "読み取れず、ここに含まれていない監査ログの行数: {0}", "无法读取、此处缺失的审计记录行数：{0}。"],
  eb_menu: ["This menu failed to draw.", "Este menú ha fallado al dibujarse.", "Dieses Menü konnte nicht dargestellt werden.", "Ce menu n'a pas pu s'afficher.", "Questo menu non è riuscito a disegnarsi.", "このメニューを表示できませんでした。", "此菜单绘制失败。"],
  eb_menu_help: ["The rest of the console and the alarms keep working. Reload the page to try again.", "El resto de la consola y las alarmas siguen funcionando. Recarga la página para volver a intentarlo.", "Der Rest der Konsole und die Alarme funktionieren weiter. Laden Sie die Seite neu, um es erneut zu versuchen.", "Le reste de la console et les alarmes continuent de fonctionner. Rechargez la page pour réessayer.", "Il resto della console e gli allarmi continuano a funzionare. Ricarica la pagina per riprovare.", "コンソールの他の部分とアラームは引き続き動作します。ページを再読み込みしてもう一度お試しください。", "控制台其余部分和警报仍正常工作。请刷新页面重试。"],
  eb_app: ["A.R.M.O.R. Studio failed to draw the page.", "A.R.M.O.R. Studio ha fallado al dibujar la página.", "A.R.M.O.R. Studio konnte die Seite nicht darstellen.", "A.R.M.O.R. Studio n'a pas pu afficher la page.", "A.R.M.O.R. Studio non è riuscito a disegnare la pagina.", "A.R.M.O.R. Studio はページを表示できませんでした。", "A.R.M.O.R. Studio 无法绘制页面。"],
  eb_reload: ["Reload", "Recargar", "Neu laden", "Recharger", "Ricarica", "再読み込み", "刷新"],
};

const PT: Record<string, string> = {
  rs_read_failed: "Não foi possível ler do servidor. Aqui nada pode ser guardado enquanto não for lido.",
  rs_retry: "Ler novamente",
  al_reading: "A ler os alarmes…",
  al_unread: "Não foi possível ler os alarmes",
  al_unread_help: "Não se sabe o que está a acontecer neste momento. Verifique a ligação ao servidor.",
  al_stale: "O servidor deixou de responder: isto é o que foi lido às {0}.",
  ack_failed: "Não foi reconhecido. {0}",
  his_export_partial: "O servidor só entrega os eventos mais recentes: os guardados mais antigos também seriam apagados e não estão na exportação.",
  apm_changed_elsewhere: "Os modos foram guardados noutro sítio enquanto editava. As suas alterações continuam aqui, e guardá-las é recusado até ficar com as guardadas.",
  apm_take_saved: "Descartar as minhas alterações e ficar com as guardadas",
  dev_url_saved: "Guardado (não é mostrado)",
  dev_url_drop_confirm: "Este dispositivo tem endereços de comando que o servidor não mostra. Ao guardar estes comandos são removidos os que não voltou a escrever. Continuar?",
  radar_stale: "Sem resposta do servidor há {0} s: os alvos estão desatualizados e não são desenhados.",
  api_code_camera_changed: "A câmara foi alterada enquanto era pesquisada. Pesquise novamente.",
  audit_unreadable: "Linhas do registo de auditoria que não puderam ser lidas e faltam aqui: {0}.",
  eb_menu: "Este menu falhou ao ser desenhado.",
  eb_menu_help: "O resto da consola e os alarmes continuam a funcionar. Recarregue a página para tentar de novo.",
  eb_app: "O A.R.M.O.R. Studio falhou ao desenhar a página.",
  eb_reload: "Recarregar",
};

export const reliabilityCatalogues: RowCatalogues = { ...cataloguesFromRows(ROWS), pt: PT };
