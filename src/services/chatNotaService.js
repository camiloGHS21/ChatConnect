import HttpClient from '@/helpers/httpClient';

/** Notas internas del chat (RF-22): las ve solo el equipo, nunca se envían por WhatsApp. */
const chatNotaService = {
  async crear(conversacionId, texto) {
    const res = await HttpClient.post(`/chat-notas/conversaciones/${conversacionId}`, { texto });
    return res.data;
  },
};

export default chatNotaService;
