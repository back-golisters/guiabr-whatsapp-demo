import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';
import { ChatMessage } from './whatsapp.service';

@WebSocketGateway({ cors: { origin: '*' } })
export class WhatsappGateway {
  @WebSocketServer()
  server: Server;

  emitNewMessage(message: ChatMessage) {
    this.server?.emit('message', message);
  }
}
