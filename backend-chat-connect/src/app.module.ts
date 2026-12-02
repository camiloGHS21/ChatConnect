import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module.js';
import { LoginModule } from './login/login.module.js';
import { ProductoModule } from './producto/producto.module.js';
import { PedidoModule } from './pedido/pedido.module.js';
import { ClienteModule } from './cliente/cliente.module.js';
import { InventarioModule } from './inventario/inventario.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { EmpresaModule } from './empresa/empresa.module.js';
import { ConsecutivoModule } from './consecutivo/consecutivo.module.js';
import { EscalaPrecioModule } from './escala-precio/escala-precio.module.js';
import { UsuarioModule } from './usuario/usuario.module.js';
import { ChatNotaModule } from './chat-nota/chat-nota.module.js';
import { MetaWhatsappModule } from './meta-whatsapp/meta-whatsapp.module.js';

@Module({
  imports: [
    DatabaseModule,
    LoginModule,
    ProductoModule,
    PedidoModule,
    ClienteModule,
    InventarioModule,
    DashboardModule,
    EmpresaModule,
    ConsecutivoModule,
    MetaWhatsappModule,
    ChatNotaModule,
    UsuarioModule,
    EscalaPrecioModule,
  ],
})
export class AppModule {}
