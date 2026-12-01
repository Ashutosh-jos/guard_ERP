/**
 * Generates a direct WhatsApp link.
 * On desktop browsers, opens web.whatsapp.com directly so it skips the intermediate
 * "Download app / Continue to chat" landing page.
 * On mobile devices, uses wa.me to open the native WhatsApp mobile app.
 */
export function getWhatsAppUrl(rawPhone, messageText) {
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  let cleanPhone = (rawPhone || '').replace(/\D/g, '');

  // Prepend 91 if it's a 10-digit Indian number without country code
  if (cleanPhone.length === 10) {
    cleanPhone = `91${cleanPhone}`;
  }

  const encodedMessage = encodeURIComponent(messageText);

  if (isMobile) {
    return cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodedMessage}`
      : `https://wa.me/?text=${encodedMessage}`;
  } else {
    // Desktop: Direct WhatsApp Web link
    return cleanPhone
      ? `https://web.whatsapp.com/send?phone=${cleanPhone}&text=${encodedMessage}`
      : `https://web.whatsapp.com/send?text=${encodedMessage}`;
  }
}
