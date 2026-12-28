const mongoose = require('mongoose');

const resenaSchema = new mongoose.Schema({
  usuario: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario' },
  nombre: { type: String, required: true, trim: true },
  calificacion: { type: Number, required: true, min: 1, max: 5 },
  comentario: { type: String, required: true, trim: true }
}, {
  timestamps: true
});

const productoSchema = new mongoose.Schema({
  nombre: { type: String, required: true, trim: true },
  descripcion: { type: String, trim: true },
  precio: { type: Number, required: true, min: 0 },
  stock: { type: Number, default: 0, min: 0 },
  imagen_url: { type: String, default: 'images/silla.png' },
  categoria: { type: mongoose.Schema.Types.ObjectId, ref: 'Categoria', required: true },
  estado: { type: Boolean, default: true },
  resenas: [resenaSchema],
  calificacion_promedio: { type: Number, default: 0 },
  total_resenas: { type: Number, default: 0 }
}, {
  timestamps: true
});

module.exports = mongoose.model('Producto', productoSchema);