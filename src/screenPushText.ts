/**
 * Interface text of the part of the card "Firmware packages" that sends a signed image to the solar screen (Configuration > Node firmware): its address, its account and password, the
 * image and the signature of its release, and the refusals the screen gives. One row per phrase in seven languages; the eighth, Portuguese (Portugal), is PT below.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D). GPL-3.0-or-later.
 */
import { cataloguesFromRows, type Row, type RowCatalogues } from "./catalogueRows";

const ROWS: Record<string, Row> = {
  sp_title: ["Send firmware to the solar screen", "Enviar firmware a la pantalla solar", "Firmware an den Solar-Bildschirm senden", "Envoyer un firmware à l'écran solaire", "Invia il firmware allo schermo solare", "ソーラー画面にファームウェアを送る", "向太阳能屏幕发送固件"],
  sp_help: [
    "The screen takes an image straight from here, signed with the key of the releases. The screen has to allow it first (\"Firmware from Studio\" on its own settings, off by default) and asks for its account and password. It checks the signature, the board and that the version is newer, installs it in the other slot and goes back to the previous one by itself if the new one does not start.",
    "La pantalla recibe una imagen directamente desde aquí, firmada con la clave de las versiones. Antes tiene que permitirlo ella («Firmware desde Studio» en sus ajustes, apagado por defecto) y pide su cuenta y contraseña. Comprueba la firma, la placa y que la versión sea más nueva, la instala en la otra ranura y vuelve sola a la anterior si la nueva no arranca.",
    "Der Bildschirm nimmt ein mit dem Schlüssel der Versionen signiertes Abbild direkt von hier an. Er muss es zuerst erlauben (\"Firmware von Studio\" in seinen Einstellungen, standardmäßig aus) und fragt nach Konto und Passwort. Er prüft Signatur, Platine und dass die Version neuer ist, installiert sie im anderen Slot und kehrt von selbst zum vorherigen zurück, wenn die neue nicht startet.",
    "L'écran reçoit une image directement d'ici, signée avec la clé des versions. Il doit d'abord l'autoriser (« Firmware depuis Studio » dans ses réglages, désactivé par défaut) et demande son compte et son mot de passe. Il vérifie la signature, la carte et que la version est plus récente, l'installe dans l'autre emplacement et revient seul au précédent si la nouvelle ne démarre pas.",
    "Lo schermo accetta un'immagine direttamente da qui, firmata con la chiave delle versioni. Prima deve consentirlo (\"Firmware da Studio\" nelle sue impostazioni, disattivato di default) e chiede il suo account e la password. Controlla la firma, la scheda e che la versione sia più nuova, la installa nell'altro slot e torna da solo al precedente se quella nuova non si avvia.",
    "画面は、リリースの鍵で署名されたイメージをここから直接受け取ります。先に画面側で許可しておく必要があり(画面の設定の「Studio からのファームウェア」、初期状態はオフ)、そのアカウントとパスワードを求めます。署名、基板、バージョンが新しいことを確認し、もう一方のスロットに書き込み、新しいものが起動しないときは自動で前のものに戻ります。",
    "屏幕可直接从这里接收用版本密钥签名的镜像。屏幕必须先允许(其设置中的“来自 Studio 的固件”，默认关闭)，并要求其账户和密码。它会检查签名、电路板以及版本是否更新，将其安装到另一个槽位，若新镜像无法启动则自动退回上一个。",
  ],
  sp_address: ["Address of the screen", "Dirección de la pantalla", "Adresse des Bildschirms", "Adresse de l'écran", "Indirizzo dello schermo", "画面のアドレス", "屏幕地址"],
  sp_user: ["Account of the screen", "Cuenta de la pantalla", "Konto des Bildschirms", "Compte de l'écran", "Account dello schermo", "画面のアカウント", "屏幕账户"],
  sp_password: ["Password of that account", "Contraseña de esa cuenta", "Passwort dieses Kontos", "Mot de passe de ce compte", "Password di quell'account", "そのアカウントのパスワード", "该账户的密码"],
  sp_image: ["Image of the screen (.bin)", "Imagen de la pantalla (.bin)", "Abbild des Bildschirms (.bin)", "Image de l'écran (.bin)", "Immagine dello schermo (.bin)", "画面のイメージ(.bin)", "屏幕镜像(.bin)"],
  sp_signature: ["Its signature (.sig2)", "Su firma (.sig2)", "Seine Signatur (.sig2)", "Sa signature (.sig2)", "La sua firma (.sig2)", "その署名(.sig2)", "其签名(.sig2)"],
  sp_send: ["Send to the screen", "Enviar a la pantalla", "An den Bildschirm senden", "Envoyer à l'écran", "Invia allo schermo", "画面に送る", "发送到屏幕"],
  sp_sending: ["Sending…", "Enviando…", "Wird gesendet…", "Envoi…", "Invio…", "送信中…", "正在发送…"],
  sp_confirm: [
    "Send this image to the screen? It restarts into the new version when the screen accepts it.",
    "¿Enviar esta imagen a la pantalla? Se reinicia con la versión nueva cuando la acepta.",
    "Dieses Abbild an den Bildschirm senden? Er startet mit der neuen Version neu, wenn er es annimmt.",
    "Envoyer cette image à l'écran ? Il redémarre avec la nouvelle version s'il l'accepte.",
    "Inviare questa immagine allo schermo? Si riavvia con la nuova versione quando la accetta.",
    "このイメージを画面に送りますか?受け付けられると、画面は新しいバージョンで再起動します。",
    "要把此镜像发送到屏幕吗？屏幕接受后会以新版本重新启动。",
  ],
  sp_sent: [
    "The screen took the image. It restarts into the new version and goes back to the previous one by itself if it does not start.",
    "La pantalla aceptó la imagen. Se reinicia con la versión nueva y vuelve sola a la anterior si no arranca.",
    "Der Bildschirm hat das Abbild angenommen. Er startet mit der neuen Version neu und kehrt von selbst zur vorherigen zurück, wenn sie nicht startet.",
    "L'écran a accepté l'image. Il redémarre avec la nouvelle version et revient seul à la précédente si elle ne démarre pas.",
    "Lo schermo ha accettato l'immagine. Si riavvia con la nuova versione e torna da solo alla precedente se non si avvia.",
    "画面がイメージを受け付けました。新しいバージョンで再起動し、起動しない場合は自動で前のバージョンに戻ります。",
    "屏幕已接受镜像。它会以新版本重新启动，若无法启动则自动退回上一个版本。",
  ],
  sp_err_generic: ["The screen did not take it.", "La pantalla no lo aceptó.", "Der Bildschirm hat es nicht angenommen.", "L'écran ne l'a pas accepté.", "Lo schermo non l'ha accettato.", "画面は受け付けませんでした。", "屏幕没有接受。"],
  sp_err_screen_unreachable: [
    "Studio could not reach the screen at that address. Check the address and that the screen is on the network; a browser may also refuse a page of another origin, in which case do it from the web of the screen.",
    "Studio no pudo llegar a la pantalla en esa dirección. Comprueba la dirección y que la pantalla esté en la red; un navegador también puede rechazar una página de otro origen: en ese caso hazlo desde la web de la pantalla.",
    "Studio konnte den Bildschirm unter dieser Adresse nicht erreichen. Prüfen Sie die Adresse und dass der Bildschirm im Netz ist; ein Browser kann auch eine Seite eines anderen Ursprungs ablehnen, dann tun Sie es über die Weboberfläche des Bildschirms.",
    "Studio n'a pas pu joindre l'écran à cette adresse. Vérifiez l'adresse et que l'écran est sur le réseau ; un navigateur peut aussi refuser une page d'une autre origine, auquel cas faites-le depuis le web de l'écran.",
    "Studio non è riuscito a raggiungere lo schermo a quell'indirizzo. Controlla l'indirizzo e che lo schermo sia in rete; un browser può anche rifiutare una pagina di un'altra origine: in quel caso fallo dal web dello schermo.",
    "Studio はそのアドレスの画面に接続できませんでした。アドレスと、画面がネットワークにあることを確認してください。ブラウザが別オリジンのページを拒否することもあり、その場合は画面のウェブから行ってください。",
    "Studio 无法连接到该地址的屏幕。请检查地址以及屏幕是否在网络中；浏览器也可能拒绝跨源页面，此时请在屏幕自带的网页上操作。",
  ],
  sp_err_push_off: ["The screen has this off. Turn on \"Firmware from Studio\" in the settings of the screen itself.", "La pantalla lo tiene apagado. Activa «Firmware desde Studio» en los ajustes de la propia pantalla.", "Der Bildschirm hat dies ausgeschaltet. Schalten Sie \"Firmware von Studio\" in den Einstellungen des Bildschirms selbst ein.", "L'écran l'a désactivé. Activez « Firmware depuis Studio » dans les réglages de l'écran lui-même.", "Lo schermo l'ha disattivato. Attiva \"Firmware da Studio\" nelle impostazioni dello schermo stesso.", "画面側でオフになっています。画面自体の設定で「Studio からのファームウェア」をオンにしてください。", "屏幕已将其关闭。请在屏幕本身的设置中开启“来自 Studio 的固件”。"],
  sp_err_not_signed_in: ["The screen did not keep the sign-in. Try again.", "La pantalla no mantuvo el inicio de sesión. Inténtalo de nuevo.", "Der Bildschirm hat die Anmeldung nicht behalten. Versuchen Sie es erneut.", "L'écran n'a pas gardé la connexion. Réessayez.", "Lo schermo non ha mantenuto l'accesso. Riprova.", "画面がサインインを保持しませんでした。もう一度お試しください。", "屏幕未保留登录。请重试。"],
  sp_err_wrong_credentials: ["Wrong account or password for the screen.", "Cuenta o contraseña de la pantalla incorrectas.", "Konto oder Passwort des Bildschirms falsch.", "Compte ou mot de passe de l'écran incorrect.", "Account o password dello schermo errati.", "画面のアカウントまたはパスワードが違います。", "屏幕的账户或密码错误。"],
  sp_err_password_required: ["The password of the account is needed.", "Hace falta la contraseña de la cuenta.", "Das Passwort des Kontos ist nötig.", "Le mot de passe du compte est nécessaire.", "Serve la password dell'account.", "アカウントのパスワードが必要です。", "需要该账户的密码。"],
  sp_err_signature_invalid: ["That signature does not check out for this image, or it is not the file of a release (.sig2).", "Esa firma no se comprueba para esta imagen, o no es el archivo de una versión (.sig2).", "Diese Signatur passt nicht zu diesem Abbild oder ist nicht die Datei einer Version (.sig2).", "Cette signature ne correspond pas à cette image, ou ce n'est pas le fichier d'une version (.sig2).", "Quella firma non risulta valida per questa immagine, oppure non è il file di una versione (.sig2).", "この署名はこのイメージでは確認できないか、リリースのファイル(.sig2)ではありません。", "此签名与该镜像不符，或不是版本的文件(.sig2)。"],
  sp_err_image_invalid: ["That file is not an image of the program of the screen, or it is not newer than the one that runs.", "Ese archivo no es una imagen del programa de la pantalla, o no es más nuevo que el que se ejecuta.", "Diese Datei ist kein Abbild des Programms des Bildschirms oder nicht neuer als das laufende.", "Ce fichier n'est pas une image du programme de l'écran, ou n'est pas plus récent que celui qui tourne.", "Quel file non è un'immagine del programma dello schermo, oppure non è più nuovo di quello in esecuzione.", "このファイルは画面のプログラムのイメージではないか、実行中のものより新しくありません。", "该文件不是屏幕程序的镜像，或不比正在运行的更新。"],
  sp_err_too_big: ["That file is larger than the slot of the screen can hold.", "Ese archivo es más grande de lo que cabe en la ranura de la pantalla.", "Diese Datei ist größer, als der Slot des Bildschirms fassen kann.", "Ce fichier est plus grand que ce que l'emplacement de l'écran peut contenir.", "Quel file è più grande di quanto lo slot dello schermo possa contenere.", "このファイルは画面のスロットに入りきらない大きさです。", "该文件超出屏幕槽位的容量。"],
  sp_err_forbidden: ["The screen refused: it is closed or the account is not allowed.", "La pantalla lo rechazó: está cerrado o la cuenta no tiene permiso.", "Der Bildschirm hat abgelehnt: gesperrt oder das Konto ist nicht berechtigt.", "L'écran a refusé : c'est fermé ou le compte n'est pas autorisé.", "Lo schermo ha rifiutato: è chiuso o l'account non è autorizzato.", "画面が拒否しました。閉じているか、アカウントに権限がありません。", "屏幕拒绝了：已关闭或该账户无权限。"],
};

const PT: Record<string, string> = {
  sp_title: "Enviar firmware para o ecrã solar",
  sp_help: "O ecrã aceita uma imagem diretamente a partir daqui, assinada com a chave das versões. Antes, o ecrã tem de o permitir («Firmware a partir do Studio» nas suas definições, desligado por predefinição) e pede a sua conta e palavra-passe. Verifica a assinatura, a placa e que a versão é mais recente, instala-a na outra ranhura e volta sozinho à anterior se a nova não arrancar.",
  sp_address: "Endereço do ecrã",
  sp_user: "Conta do ecrã",
  sp_password: "Palavra-passe dessa conta",
  sp_image: "Imagem do ecrã (.bin)",
  sp_signature: "A sua assinatura (.sig2)",
  sp_send: "Enviar para o ecrã",
  sp_sending: "A enviar…",
  sp_confirm: "Enviar esta imagem para o ecrã? Reinicia com a versão nova quando a aceita.",
  sp_sent: "O ecrã aceitou a imagem. Reinicia com a versão nova e volta sozinho à anterior se não arrancar.",
  sp_err_generic: "O ecrã não a aceitou.",
  sp_err_screen_unreachable: "O Studio não conseguiu chegar ao ecrã nesse endereço. Verifique o endereço e se o ecrã está na rede; um navegador também pode recusar uma página de outra origem e, nesse caso, faça-o a partir da web do ecrã.",
  sp_err_push_off: "O ecrã tem isto desligado. Ligue «Firmware a partir do Studio» nas definições do próprio ecrã.",
  sp_err_not_signed_in: "O ecrã não manteve o início de sessão. Tente de novo.",
  sp_err_wrong_credentials: "Conta ou palavra-passe do ecrã incorretas.",
  sp_err_password_required: "É preciso a palavra-passe da conta.",
  sp_err_signature_invalid: "Essa assinatura não corresponde a esta imagem, ou não é o ficheiro de uma versão (.sig2).",
  sp_err_image_invalid: "Esse ficheiro não é uma imagem do programa do ecrã, ou não é mais recente do que o que está em execução.",
  sp_err_too_big: "Esse ficheiro é maior do que cabe na ranhura do ecrã.",
  sp_err_forbidden: "O ecrã recusou: está fechado ou a conta não tem permissão.",
};

export const screenPushCatalogues: RowCatalogues = { ...cataloguesFromRows(ROWS), pt: PT };
