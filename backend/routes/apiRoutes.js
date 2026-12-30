const express = require('express');
const router = express.Router();

// Controladores y Modelos
const authCtrl = require('../controllers/authController');
const Producto = require('../models/Producto');
const Pedido = require('../models/Pedido');
const Categoria = require('../models/Categoria');
const Usuario = require('../models/Usuario');
const Carrito = require('../models/Carrito');

// ==========================================
// 1. AUTENTICACIÓN Y USUARIOS
// ==========================================
router.post('/auth/registro', authCtrl.registrar);
router.post('/auth/login', authCtrl.login);

router.get('/usuarios', async (req, res) => {
  try {
    const usuarios = await Usuario.find().select('-contraseña');
    res.json(usuarios);
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/usuarios/:id/perfil', async (req, res) => {
  try {
    const perfil = await Usuario.findById(req.params.id).select('-contraseña');
    if (!perfil) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(perfil);
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.put('/usuarios/:id', async (req, res) => {
  try {
    const { nombre, correo, avatar } = req.body;
    const camposActualizar = {};
    if (nombre !== undefined) camposActualizar.nombre = nombre;
    if (correo !== undefined) camposActualizar.correo = correo;
    if (avatar !== undefined) camposActualizar.avatar = avatar;

    const actualizado = await Usuario.findByIdAndUpdate(
      req.params.id,
      camposActualizar,
      { new: true, runValidators: true }
    ).select('-contraseña');
    res.json({ mensaje: 'Perfil actualizado', usuario: actualizado });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.delete('/usuarios/:id', async (req, res) => {
  try {
    await Usuario.findByIdAndDelete(req.params.id);
    await Carrito.findOneAndDelete({ usuario: req.params.id });
    res.json({ mensaje: 'Cuenta de usuario eliminada' });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==========================================
// 2. CATEGORÍAS
// ==========================================
router.get('/categorias', async (req, res) => {
  try {
    const categorias = await Categoria.find();
    res.json(categorias);
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/categorias/:id', async (req, res) => {
  try {
    const categoria = await Categoria.findById(req.params.id);
    if (!categoria) return res.status(404).json({ error: 'Categoría no encontrada' });
    res.json(categoria);
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.post('/categorias', async (req, res) => {
  try {
    const nuevaCategoria = await Categoria.create(req.body);
    res.status(201).json({ id: nuevaCategoria._id, mensaje: 'Categoría creada' });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.delete('/categorias/:id', async (req, res) => {
  try {
    await Categoria.findByIdAndDelete(req.params.id);
    res.json({ mensaje: 'Categoría eliminada' });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==========================================
// 3. PRODUCTOS / CATÁLOGO
// ==========================================
router.get('/productos', async (req, res) => {
  try {
    const productos = await Producto.find().populate('categoria');
    res.json(productos);
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/productos/:id', async (req, res) => {
  try {
    const producto = await Producto.findById(req.params.id).populate('categoria');
    if (!producto) return res.status(404).json({ error: 'Producto no encontrado' });
    res.json(producto);
  } catch (error) { res.status(500).json({ error: error.message }); }
});

function escaparRegex(texto) {
  return String(texto).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function usuarioComproProducto(idUsuario, nombreProducto) {
  const mongoose = require('mongoose');
  if (!mongoose.Types.ObjectId.isValid(idUsuario)) return false;
  const pedido = await Pedido.findOne({
    usuario: idUsuario,
    'items.producto': { $regex: new RegExp(`^${escaparRegex(nombreProducto)}$`, 'i') },
    'pago.estado': { $ne: 'Rechazado' }
  });
  return Boolean(pedido);
}

router.get('/productos/:id/puede-resenar/:idUsuario', async (req, res) => {
  try {
    const producto = await Producto.findById(req.params.id);
    if (!producto) return res.status(404).json({ error: 'Producto no encontrado' });

    const compro = await usuarioComproProducto(req.params.idUsuario, producto.nombre);
    const miResena = (producto.resenas || []).find(
      (r) => String(r.usuario) === String(req.params.idUsuario)
    );

    res.json({
      puedeResenar: compro,
      yaReseno: Boolean(miResena),
      miResena: miResena || null
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/productos/:id/resenas', async (req, res) => {
  try {
    const { usuarioId, calificacion, comentario } = req.body;
    const estrellas = parseInt(calificacion, 10);

    if (!usuarioId) {
      return res.status(401).json({ error: 'Debes iniciar sesión para calificar un producto.' });
    }
    if (!estrellas || estrellas < 1 || estrellas > 5) {
      return res.status(400).json({ error: 'La calificación debe ser entre 1 y 5 estrellas.' });
    }
    if (!comentario || !String(comentario).trim()) {
      return res.status(400).json({ error: 'Por favor escribe un comentario sobre el producto.' });
    }

    const producto = await Producto.findById(req.params.id);
    if (!producto) return res.status(404).json({ error: 'Producto no encontrado' });

    const compro = await usuarioComproProducto(usuarioId, producto.nombre);
    if (!compro) {
      return res.status(403).json({
        error: 'Solo los clientes que han comprado este producto pueden dejar una reseña.'
      });
    }

    const usuario = await Usuario.findById(usuarioId).select('nombre avatar');
    if (!usuario) return res.status(404).json({ error: 'Usuario no encontrado' });

    const textoLimpio = String(comentario).trim();
    const indiceExistente = (producto.resenas || []).findIndex(
      (r) => String(r.usuario) === String(usuarioId)
    );

    if (indiceExistente > -1) {
      producto.resenas[indiceExistente].calificacion = estrellas;
      producto.resenas[indiceExistente].comentario = textoLimpio;
      producto.resenas[indiceExistente].nombreUsuario = usuario.nombre;
      producto.resenas[indiceExistente].avatarUsuario = usuario.avatar || '';
      producto.resenas[indiceExistente].fecha = new Date();
    } else {
      producto.resenas.push({
        usuario: usuario._id,
        nombreUsuario: usuario.nombre,
        avatarUsuario: usuario.avatar || '',
        calificacion: estrellas,
        comentario: textoLimpio,
        fecha: new Date()
      });
    }

    const total = producto.resenas.length;
    const suma = producto.resenas.reduce((acc, r) => acc + Number(r.calificacion || 0), 0);
    producto.totalResenas = total;
    producto.calificacionPromedio = total > 0 ? Math.round((suma / total) * 10) / 10 : 0;

    await producto.save();
    const actualizado = await Producto.findById(producto._id).populate('categoria');

    res.status(201).json({
      mensaje: indiceExistente > -1 ? 'Reseña actualizada con éxito' : '¡Gracias por tu reseña!',
      producto: actualizado
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/productos', async (req, res) => {
  try {
    const nuevoProducto = await Producto.create(req.body);
    res.status(201).json({ id: nuevoProducto._id, mensaje: 'Producto creado exitosamente' });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.put('/productos/:id', async (req, res) => {
  try {
    const actualizado = await Producto.findByIdAndUpdate(req.params.id, req.body, { new: true }).populate('categoria');
    res.json({ mensaje: 'Producto modificado', producto: actualizado });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.delete('/productos/:id', async (req, res) => {
  try {
    await Producto.findByIdAndDelete(req.params.id);
    res.json({ mensaje: 'Producto eliminado' });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

// Obtener reseñas de un producto
router.get('/productos/:id/resenas', async (req, res) => {
  try {
    const producto = await Producto.findById(req.params.id).select('resenas calificacion_promedio total_resenas');
    if (!producto) return res.status(404).json({ error: 'Producto no encontrado' });
    res.json({
      resenas: producto.resenas || [],
      calificacion_promedio: producto.calificacion_promedio || 0,
      total_resenas: producto.total_resenas || 0
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Saber si un usuario puede reseñar un producto
router.get('/productos/:id/puede-resenar/:idUsuario', async (req, res) => {
  try {
    const { id, idUsuario } = req.params;
    if (!mongoose.Types.ObjectId.isValid(idUsuario)) {
      return res.json({ puede: false, motivo: 'no_autenticado' });
    }

    const producto = await Producto.findById(id).select('nombre resenas');
    if (!producto) return res.status(404).json({ error: 'Producto no encontrado' });

    const yaReseno = (producto.resenas || []).some(
      r => String(r.usuario || '') === String(idUsuario)
    );
    if (yaReseno) {
      return res.json({ puede: false, motivo: 'ya_reseno' });
    }

    const idProducto = String(producto._id);
    const nombreProducto = (producto.nombre || '').trim().toLowerCase();

    const pedidos = await Pedido.find({
      usuario: idUsuario,
      'pago.estado': { $in: ['Aprobado', 'Completado', 'aprobado', 'completado'] }
    });

    const loCompro = pedidos.some(p => {
      const lista = p.items || p.productos || [];
      return lista.some(item => {
        const idItem = String(item.producto?._id || item.producto || '');
        const nomItem = (item.nombre || '').trim().toLowerCase();
        return (idItem && idItem === idProducto) || (nomItem && nomItem === nombreProducto);
      });
    });

    res.json({
      puede: loCompro,
      motivo: loCompro ? 'ok' : 'no_comprado'
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Crear reseña SOLO si el usuario compró ese producto
router.post('/productos/:id/resenas', async (req, res) => {
  try {
    const { usuario, nombre, calificacion, comentario } = req.body;

    // 1. Exigir usuario válido (debe haber iniciado sesión)
    if (!usuario || !mongoose.Types.ObjectId.isValid(usuario)) {
      return res.status(401).json({
        error: 'Debes iniciar sesión para poder dejar una reseña.'
      });
    }

    const producto = await Producto.findById(req.params.id);
    if (!producto) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }

    // 2. Verificar en la colección Pedido si este usuario compró este producto
    const idProducto = String(producto._id);
    const nombreProducto = (producto.nombre || '').trim().toLowerCase();

    const pedidosUsuario = await Pedido.find({
      usuario: usuario,
      'pago.estado': { $in: ['Aprobado', 'Completado', 'aprobado', 'completado'] }
    });

    const loCompro = pedidosUsuario.some(pedido => {
      const lista = pedido.items || pedido.productos || [];
      return lista.some(item => {
        const idItem = String(item.producto?._id || item.producto || '');
        const nomItem = (item.nombre || '').trim().toLowerCase();
        return (idItem && idItem === idProducto) || (nomItem && nomItem === nombreProducto);
      });
    });

    if (!loCompro) {
      return res.status(403).json({
        error: 'Solo los clientes que han comprado este producto pueden dejar una reseña.'
      });
    }

    // 3. Evitar que el mismo usuario reseñe dos veces el mismo producto (opcional pero recomendado)
    const yaReseno = (producto.resenas || []).some(
      r => String(r.usuario || '') === String(usuario)
    );
    if (yaReseno) {
      return res.status(400).json({
        error: 'Ya publicaste una reseña para este producto.'
      });
    }

    // 4. Guardar la reseña y recalcular el promedio real
    const rating = Math.min(5, Math.max(1, Number(calificacion) || 5));
    producto.resenas.unshift({
      usuario: usuario,
      nombre: (nombre || 'Cliente Zen').trim(),
      calificacion: rating,
      comentario: (comentario || '').trim()
    });

    producto.total_resenas = producto.resenas.length;
    const suma = producto.resenas.reduce((acc, r) => acc + Number(r.calificacion || 0), 0);
    producto.calificacion_promedio = Number((suma / producto.total_resenas).toFixed(1));

    await producto.save();

    res.status(201).json({
      mensaje: 'Reseña publicada (Compra verificada)',
      resenas: producto.resenas,
      calificacion_promedio: producto.calificacion_promedio,
      total_resenas: producto.total_resenas
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// 4. PEDIDOS
// ==========================================
router.post('/pedidos', async (req, res) => {
  try {
    const nuevoPedido = await Pedido.create(req.body);
    res.status(201).json({ idPedido: nuevoPedido._id, mensaje: 'Pedido procesado correctamente' });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/pedidos', async (req, res) => {
  try {
    const pedidos = await Pedido.find().populate('usuario', 'nombre correo');
    res.json(pedidos);
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/pedidos/usuario/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.json([]);
    }
    const pedidos = await Pedido.find({ usuario: req.params.id }).sort({ createdAt: -1 });
    res.json(pedidos);
  } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==========================================
// 5. ACTUALIZACIONES INTEGRADAS (Pagos y Envíos)
// ==========================================
router.put('/pedidos/:id/pago', async (req, res) => {
  try {
    const { estado_pago, referencia } = req.body;
    await Pedido.findByIdAndUpdate(req.params.id, {
      'pago.estado': estado_pago,
      ...(referencia !== undefined ? { 'pago.referencia_epayco': referencia } : {})
    });
    res.json({ mensaje: 'Estado del pago actualizado' });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.put('/pedidos/:id/envio', async (req, res) => {
  try {
    const { estado_envio, numero_guia } = req.body;
    await Pedido.findByIdAndUpdate(req.params.id, {
      'envio.estado': estado_envio,
      ...(numero_guia !== undefined ? { 'envio.numero_guia': numero_guia } : {}),
      'envio.fecha_despacho': Date.now()
    });
    res.json({ mensaje: 'Información de envío actualizada' });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==========================================
// 6. PUNTOS FIDELIDAD
// ==========================================
router.put('/puntos/sumar', async (req, res) => {
  try {
    const { id_usuario, puntos } = req.body;
    await Usuario.findByIdAndUpdate(id_usuario, {
      $inc: { puntos_zen: puntos }
    });
    res.json({ mensaje: `Se sumaron ${puntos} puntos Zen al usuario` });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==========================================
// 7. CARRITO DE COMPRAS POR USUARIO
// ==========================================
router.get('/carrito/:idUsuario', async (req, res) => {
  try {
    let carrito = await Carrito.findOne({ usuario: req.params.idUsuario });
    if (!carrito) {
      carrito = await Carrito.create({ usuario: req.params.idUsuario, items: [] });
    }
    res.json(carrito);
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.post('/carrito/:idUsuario/agregar', async (req, res) => {
  try {
    const { nombre, precio, imagen, categoria, cantidad, producto } = req.body;
    let carrito = await Carrito.findOne({ usuario: req.params.idUsuario });
    if (!carrito) {
      carrito = await Carrito.create({ usuario: req.params.idUsuario, items: [] });
    }

    const itemIndex = carrito.items.findIndex(item => item.nombre === nombre);
    if (itemIndex > -1) {
      carrito.items[itemIndex].cantidad += (parseInt(cantidad) || 1);
    } else {
      carrito.items.push({
        producto,
        nombre,
        precio: parseFloat(precio) || 0,
        imagen,
        categoria,
        cantidad: parseInt(cantidad) || 1
      });
    }

    await carrito.save();
    res.json(carrito);
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.put('/carrito/:idUsuario/item', async (req, res) => {
  try {
    const { nombre, cantidad } = req.body;
    let carrito = await Carrito.findOne({ usuario: req.params.idUsuario });
    if (!carrito) return res.status(404).json({ error: 'Carrito no encontrado' });

    const itemIndex = carrito.items.findIndex(item => item.nombre === nombre);
    if (itemIndex > -1) {
      const nuevaCantidad = parseInt(cantidad);
      if (nuevaCantidad <= 0) {
        carrito.items.splice(itemIndex, 1);
      } else {
        carrito.items[itemIndex].cantidad = nuevaCantidad;
      }
      await carrito.save();
      return res.json(carrito);
    }
    return res.status(404).json({ error: 'Producto no encontrado en el carrito' });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.delete('/carrito/:idUsuario/item/:nombre', async (req, res) => {
  try {
    let carrito = await Carrito.findOne({ usuario: req.params.idUsuario });
    if (!carrito) return res.status(404).json({ error: 'Carrito no encontrado' });

    const nombreDecodificado = decodeURIComponent(req.params.nombre);
    carrito.items = carrito.items.filter(item => item.nombre !== nombreDecodificado);
    await carrito.save();
    res.json(carrito);
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.delete('/carrito/:idUsuario/vaciar', async (req, res) => {
  try {
    let carrito = await Carrito.findOne({ usuario: req.params.idUsuario });
    if (!carrito) {
      carrito = await Carrito.create({ usuario: req.params.idUsuario, items: [] });
    } else {
      carrito.items = [];
      await carrito.save();
    }
    res.json({ mensaje: 'Carrito vaciado exitosamente', carrito });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==========================================
// 8. CONTROL ADMIN: BLOQUEO DE USUARIOS
// ==========================================
router.patch('/usuarios/:id/bloqueo', async (req, res) => {
  try {
    const { bloqueado } = req.body;
    const actualizado = await Usuario.findByIdAndUpdate(
      req.params.id,
      { bloqueado: Boolean(bloqueado) },
      { new: true, strict: false }
    ).select('-contraseña');
    if (!actualizado) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json({ mensaje: bloqueado ? 'Usuario bloqueado' : 'Usuario desbloqueado', usuario: actualizado });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// 9. CONTROL ADMIN: TODAS LAS RESEÑAS
// ==========================================
router.get('/resenas', async (req, res) => {
  try {
    const productos = await Producto.find().select('nombre resenas');
    const todas = [];
    productos.forEach(p => {
      (p.resenas || []).forEach(r => {
        todas.push({
          _id: r._id,
          producto: { _id: p._id, nombre: p.nombre },
          nombre: r.nombre || 'Cliente Zen',
          calificacion: r.calificacion || 0,
          comentario: r.comentario || '',
          fecha: r.fecha || r.createdAt
        });
      });
    });
    todas.sort((a, b) => new Date(b.fecha || 0) - new Date(a.fecha || 0));
    res.json(todas);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/resenas/:idResena', async (req, res) => {
  try {
    const { idResena } = req.params;
    const producto = await Producto.findOne({ 'resenas._id': idResena });
    if (!producto) return res.status(404).json({ error: 'Reseña no encontrada' });

    producto.resenas = producto.resenas.filter(r => String(r._id) !== String(idResena));
    producto.total_resenas = producto.resenas.length;
    const suma = producto.resenas.reduce((acc, r) => acc + Number(r.calificacion || 0), 0);
    producto.calificacion_promedio = producto.total_resenas > 0
      ? Number((suma / producto.total_resenas).toFixed(1))
      : 0;

    await producto.save();
    res.json({ mensaje: 'Reseña eliminada y promedio actualizado' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// 10. CONTROL ADMIN: CUPONES Y PROMOCIONES
// ==========================================
const CuponSchema = new mongoose.Schema({
  codigo: { type: String, required: true, unique: true, uppercase: true, trim: true },
  descuento: { type: Number, required: true, min: 1, max: 100 },
  vencimiento: { type: Date, required: true },
  usos: { type: Number, default: 0 }
}, { timestamps: true });

const Cupon = mongoose.models.Cupon || mongoose.model('Cupon', CuponSchema);

router.get('/cupones', async (req, res) => {
  try {
    const cupones = await Cupon.find().sort({ createdAt: -1 });
    res.json(cupones);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/cupones', async (req, res) => {
  try {
    const { codigo, descuento, vencimiento } = req.body;
    const nuevo = await Cupon.create({
      codigo: (codigo || '').trim().toUpperCase(),
      descuento: Number(descuento),
      vencimiento
    });
    res.status(201).json({ mensaje: 'Cupón creado', cupon: nuevo });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/cupones/:id', async (req, res) => {
  try {
    await Cupon.findByIdAndDelete(req.params.id);
    res.json({ mensaje: 'Cupón eliminado' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// 8. PASARELA DE PAGOS - WOMPI SANDBOX
// ==========================================
function wompiKeysConfiguradas() {
  const pub = process.env.WOMPI_PUBLIC_KEY || '';
  const priv = process.env.WOMPI_PRIVATE_KEY || '';
  const integrity = process.env.WOMPI_INTEGRITY_SECRET || '';
  return (
    pub.startsWith('pub_test_') && !pub.includes('REEMPLAZAR') &&
    priv.startsWith('prv_test_') && !priv.includes('REEMPLAZAR') &&
    integrity.length > 10 && !integrity.includes('REEMPLAZAR')
  );
}

function consultarWompiSandbox(pathEndpoint, privateKey) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'sandbox.wompi.co',
        path: pathEndpoint,
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${privateKey}`
        }
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            resolve({ statusCode: res.statusCode, body: parsed });
          } catch (e) {
            reject(new Error('Respuesta inválida de Wompi Sandbox'));
          }
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

router.post('/pagos/wompi/iniciar', async (req, res) => {
  try {
    if (!wompiKeysConfiguradas()) {
      return res.status(400).json({
        error: 'Las llaves de Wompi Sandbox no están configuradas en backend/config/.env (WOMPI_PUBLIC_KEY, WOMPI_PRIVATE_KEY, WOMPI_INTEGRITY_SECRET).'
      });
    }

    const { total, usuarioId } = req.body;
    const totalNumerico = parseFloat(total);
    if (!totalNumerico || totalNumerico <= 0) {
      return res.status(400).json({ error: 'El monto total del pedido debe ser mayor a 0.' });
    }

    // Convertir de USD (moneda mostrada en catálogo) a COP y luego a centavos (mínimo Wompi: $1,500 COP = 150000 centavos)
    const trm = parseFloat(process.env.WOMPI_TRM) || 4000;
    const totalCOP = Math.max(1500, Math.round(totalNumerico * trm));
    const amountInCents = totalCOP * 100;
    const currency = 'COP';
    const sufijoUsuario = usuarioId ? String(usuarioId).slice(-6) : 'GUEST';
    const reference = `ZEN-${Date.now()}-${sufijoUsuario}`;

    const concatenated = `${reference}${amountInCents}${currency}${process.env.WOMPI_INTEGRITY_SECRET}`;
    const signature = crypto.createHash('sha256').update(concatenated).digest('hex');

    res.json({
      publicKey: process.env.WOMPI_PUBLIC_KEY,
      reference,
      amountInCents,
      currency,
      signature,
      totalCOP,
      trm
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/pagos/wompi/verificar/:transactionId', async (req, res) => {
  try {
    if (!wompiKeysConfiguradas()) {
      return res.status(400).json({
        error: 'Las llaves de Wompi Sandbox no están configuradas en backend/config/.env.'
      });
    }

    const { transactionId } = req.params;
    const respuesta = await consultarWompiSandbox(
      `/v1/transactions/${encodeURIComponent(transactionId)}`,
      process.env.WOMPI_PRIVATE_KEY
    );

    if (respuesta.statusCode !== 200 || !respuesta.body?.data) {
      return res.status(respuesta.statusCode || 502).json({
        error: 'No se pudo verificar la transacción en Wompi Sandbox',
        detalle: respuesta.body
      });
    }

    const tx = respuesta.body.data;
    res.json({
      id: tx.id,
      reference: tx.reference,
      status: tx.status,
      status_message: tx.status_message,
      amount_in_cents: tx.amount_in_cents,
      currency: tx.currency,
      payment_method_type: tx.payment_method_type
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Webhook oficial de Wompi para eventos (ej: transaction.updated)
router.post('/pagos/wompi/eventos', async (req, res) => {
  try {
    const evento = req.body;
    const eventsSecret = process.env.WOMPI_EVENTS_SECRET || '';
    const tieneSecretReal = eventsSecret && !eventsSecret.includes('REEMPLAZAR');

    if (tieneSecretReal && evento?.signature?.properties && evento?.timestamp !== undefined) {
      const propiedades = evento.signature.properties;
      const dataObj = evento.data || {};

      const valores = propiedades.map((ruta) => {
        return ruta.split('.').reduce((acc, parte) => (acc && acc[parte] !== undefined ? acc[parte] : ''), dataObj);
      }).join('');

      const cadena = `${valores}${evento.timestamp}${eventsSecret}`;
      const checksumCalculado = crypto.createHash('sha256').update(cadena).digest('hex');
      const checksumRecibido = req.headers['x-event-checksum'] || evento.signature.checksum || '';

      if (
        checksumCalculado.length !== checksumRecibido.length ||
        !crypto.timingSafeEqual(Buffer.from(checksumCalculado), Buffer.from(checksumRecibido))
      ) {
        return res.status(401).json({ error: 'Firma de evento Wompi inválida' });
      }
    }

    if (evento?.event === 'transaction.updated' && evento?.data?.transaction) {
      const tx = evento.data.transaction;
      const nuevoEstado =
        tx.status === 'APPROVED' ? 'Completado'
        : tx.status === 'PENDING' ? 'Pendiente'
        : 'Rechazado';

      await Pedido.findOneAndUpdate(
        {
          $or: [
            { 'pago.transaccion_id': tx.id },
            { 'pago.referencia_wompi': tx.reference }
          ]
        },
        {
          'pago.estado': nuevoEstado,
          'pago.transaccion_id': tx.id,
          'pago.referencia_wompi': tx.reference
        }
      );
      console.log(`📩 Evento Wompi [${tx.reference}]: ${tx.status} -> ${nuevoEstado}`);
    }

    res.status(200).json({ recibido: true });
  } catch (error) {
    console.error('Error procesando webhook Wompi:', error.message);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;