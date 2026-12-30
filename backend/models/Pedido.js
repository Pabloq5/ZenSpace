const mongoose = require('mongoose');

const pedidoSchema = new mongoose.Schema({
  usuario: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', required: true },

  items: [{
    producto: { type: String, required: true },
    cantidad: { type: Number, required: true, min: 1 },
    precio_unitario: { type: Number, required: true }
  }],

  total: { type: Number, required: true },

  pago: {
    metodo: { type: String, default: 'Wompi Sandbox' },
    estado: { type: String, default: 'Pendiente' },
    referencia_epayco: { type: String },
    referencia_wompi: { type: String },
    transaccion_id: { type: String }
  },

  envio: {
    estado: { type: String, default: 'Pendiente' }, // Pendiente, Preparando, En camino, Entregado, Cancelado
    direccion: { type: String, trim: true },
    telefono: { type: String, trim: true },
    numero_guia: { type: String },
    fecha_despacho: { type: Date }
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('Pedido', pedidoSchema);