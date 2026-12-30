const mongoose = require('mongoose');

const productoSchema = new mongoose.Schema({
  nombre: { type: String, required: true, trim: true },
  descripcion: { type: String, trim: true },
  precio: { type: Number, required: true, min: 0 },
  stock: { type: Number, default: 0, min: 0 },
  imagen_url: { type: String, default: 'images/silla.png' },
  categoria: { type: mongoose.Schema.Types.ObjectId, ref: 'Categoria', required: true },
  estado: { type: Boolean, default: true },
  imagen_url: { type: String }, // Ej: "./images/silla.png"
  
  // Apunta al ObjectId de la colección Categoria
  categoria: { type: mongoose.Schema.Types.ObjectId, ref: 'Categoria' } 
}, { timestamps: true });


module.exports = mongoose.model('Producto', productoSchema);
