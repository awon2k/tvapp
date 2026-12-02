package de.awon2k.tvapp;

import android.service.notification.NotificationListenerService;

/**
 * Only exists so Android lets the launcher read "what is playing" (title, artist, cover)
 * from apps that publish a media session, and send play/pause to them.
 * No notifications are read or stored.
 */
public class MediaListener extends NotificationListenerService {
}
