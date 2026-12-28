document.addEventListener('DOMContentLoaded', () => {
  const API_URL = (window.location.hostname === 'localhost' && window.location.port === '3000')
    ? '/api'
    : 'http://localhost:3000/api';

  // ==========================================
  // CABECERA DE USUARIO (COMÚN EN TODO ADMIN)
  // ==========================================
  try {
    const usuarioRaw = localStorage.getItem('zenspace-usuario');
    if (usuarioRaw) {
      const u = JSON.parse(usuarioRaw);
      const spanUsr = document.querySelector('.usario span');
      if (spanUsr && u.nombre) {
        spanUsr.textContent = u.nombre + (u.rol === 'tienda' ? ' (Tienda)' : '');
      }
    }
  } catch (e) {}

  function normalizarImagenAdmin(url) {
    if (!url) return '/images/silla.png';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    let limpia = url.replace(/^(\.\.\/)+Cliente\//, '').replace(/^(\.\/)+/, '').replace(/^\/+/, '');
    return '/' + limpia;
  }

  function formatearFechaCorta(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    return d.toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: '2-digit' });
  }

  function obtenerClasePago(estado) {
    const e = (estado || '').toLowerCase();
    if (e.includes('aprobad') || e.includes('completad')) return 'aprobado';
    if (e.includes('revisad') || e.includes('cancelad') || e.includes('rechazad')) return 'revisado';
    return 'pendiente';
  }

  function obtenerClaseLogistica(estado) {
    const e = (estado || '').toLowerCase();
    if (e.includes('entregad')) return 'entregado';
    if (e.includes('prepar')) return 'preparando';
    if (e.includes('cancelad')) return 'cancelado';
    return '';
  }

  // ==========================================
  // 1. DASHBOARD PRINCIPAL (dashboard.html)
  // ==========================================
  const kpiVentasDia = document.getElementById('kpi-ventas-dia');
  const kpiPedidosPendientes = document.getElementById('kpi-pedidos-pendientes');
  const kpiStockBajo = document.getElementById('kpi-stock-bajo');
  const kpiNuevosClientes = document.getElementById('kpi-nuevos-clientes');
  const svgGrafico = document.getElementById('svg-grafico-dashboard');
  const listaTransacciones = document.getElementById('lista-ultimas-transacciones');
  const btnExportar = document.getElementById('btn-exportar-reporte');
  const btnRefrescarDash = document.getElementById('btn-refrescar-dashboard');

  let pedidosCacheDashboard = [];

  async function cargarDashboard() {
    if (!kpiVentasDia) return;

    try {
      const [resPed, resProd, resUsr] = await Promise.all([
        fetch(`${API_URL}/pedidos`),
        fetch(`${API_URL}/productos`),
        fetch(`${API_URL}/usuarios`)
      ]);

      const pedidos = resPed.ok ? await resPed.json() : [];
      const productos = resProd.ok ? await resProd.json() : [];
      const usuarios = resUsr.ok ? await resUsr.json() : [];

      pedidosCacheDashboard = Array.isArray(pedidos) ? pedidos : [];

      // Ventas del día (o total si no hay ventas hoy)
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      const ventasHoy = pedidosCacheDashboard
        .filter(p => p.createdAt && new Date(p.createdAt) >= hoy)
        .reduce((acc, p) => acc + Number(p.total || 0), 0);
      const ventasTotales = pedidosCacheDashboard.reduce((acc, p) => acc + Number(p.total || 0), 0);
      kpiVentasDia.textContent = `$${(ventasHoy > 0 ? ventasHoy : ventasTotales).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      const varVentas = document.getElementById('kpi-ventas-var');
      if (varVentas) varVentas.textContent = ventasHoy > 0 ? 'Hoy' : 'Total';

      // Pedidos pendientes
      const pendientes = pedidosCacheDashboard.filter(p => {
        const est = (p.envio?.estado || 'Pendiente').toLowerCase();
        return est.includes('pendient') || est.includes('prepar');
      }).length;
      kpiPedidosPendientes.textContent = pendientes;

      // Stock bajo (< 10)
      const stockBajo = (Array.isArray(productos) ? productos : []).filter(p => Number(p.stock ?? 0) < 10).length;
      kpiStockBajo.textContent = stockBajo;

      // Clientes registrados
      const clientes = (Array.isArray(usuarios) ? usuarios : []).filter(u => (u.rol || 'cliente') === 'cliente').length;
      kpiNuevosClientes.textContent = clientes;

      // Gráfico semanal real (Lun=0 .. Dom=6)
      if (svgGrafico) {
        const ventasSemana = [0, 0, 0, 0, 0, 0, 0];
        const puntosSemana = [0, 0, 0, 0, 0, 0, 0];

        pedidosCacheDashboard.forEach(p => {
          const d = p.createdAt ? new Date(p.createdAt) : new Date();
          const idx = (d.getDay() + 6) % 7; // Convierte Dom=0 a 6, Lun=1 a 0
          const total = Number(p.total || 0);
          ventasSemana[idx] += total;
          puntosSemana[idx] += Math.floor(total * 0.1) * 10; // Escala visual
        });

        const maxVal = Math.max(1000, ...ventasSemana, ...puntosSemana);
        const redondeado = Math.ceil(maxVal / 500) * 500;
        const ejeMax = document.getElementById('eje-max');
        const eje75 = document.getElementById('eje-75');
        const eje50 = document.getElementById('eje-50');
        const eje25 = document.getElementById('eje-25');
        if (ejeMax) ejeMax.textContent = redondeado;
        if (eje75) eje75.textContent = Math.round(redondeado * 0.75);
        if (eje50) eje50.textContent = Math.round(redondeado * 0.5);
        if (eje25) eje25.textContent = Math.round(redondeado * 0.25);

        const xs = [45, 150, 255, 360, 465, 570, 675];
        const toY = (val) => Math.round(200 - (val / redondeado) * 180);

        const ptsVentas = xs.map((x, i) => `${x},${toY(ventasSemana[i])}`).join(' ');
        const ptsRed = xs.map((x, i) => `${x},${toY(puntosSemana[i])}`).join(' ');

        const circulosVentas = xs.map((x, i) => `<circle cx="${x}" cy="${toY(ventasSemana[i])}" r="4" class="punto_ventas"/>`).join('');
        const circulosRed = xs.map((x, i) => `<circle cx="${x}" cy="${toY(puntosSemana[i])}" r="4" class="punto_redimidos"/>`).join('');

        svgGrafico.innerHTML = `
          <polyline points="${ptsVentas}" fill="none" stroke="#1d3f72" stroke-width="2.5" />
          <polyline points="${ptsRed}" fill="none" stroke="#10b981" stroke-width="2.5" />
          ${circulosVentas}
          ${circulosRed}
        `;
      }

      // Últimas transacciones (máximo 4)
      if (listaTransacciones) {
        const ordenados = [...pedidosCacheDashboard].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).slice(0, 4);
        if (ordenados.length === 0) {
          listaTransacciones.innerHTML = `<p style="text-align:center; padding:25px 10px; font-size:12px; color:#888;">Sin transacciones registradas aún.</p>`;
        } else {
          listaTransacciones.innerHTML = ordenados.map(p => {
            const idCorto = `#${String(p._id || '').slice(-4).toUpperCase()}`;
            const cliente = p.usuario?.nombre || 'Cliente Zen';
            const fecha = formatearFechaCorta(p.createdAt);
            const total = Number(p.total || 0).toFixed(2);
            const estadoPago = p.pago?.estado || 'Pendiente';
            const clasePago = obtenerClasePago(estadoPago);
            return `
              <div class="transaccion">
                <div class="informacion_transaccion">
                  <strong>${idCorto}</strong>
                  <span>${cliente}</span>
                  <small>${fecha}</small>
                </div>
                <div class="detalle_transaccion">
                  <strong>$${total}</strong>
                  <span class="estado_transaccion ${clasePago}">${estadoPago}</span>
                </div>
              </div>
            `;
          }).join('');
        }
      }
    } catch (err) {
      console.error('Error cargando dashboard:', err);
      if (listaTransacciones) {
        listaTransacciones.innerHTML = `<p style="text-align:center; padding:20px; font-size:12px; color:#dc2626;">Error al conectar con el servidor.</p>`;
      }
    }
  }

  if (btnRefrescarDash) {
    btnRefrescarDash.onclick = cargarDashboard;
  }

  if (btnExportar) {
    btnExportar.onclick = () => {
      if (pedidosCacheDashboard.length === 0) {
        alert('No hay pedidos para exportar.');
        return;
      }
      const filas = [
        ['ID', 'Cliente', 'Correo', 'Fecha', 'Total', 'Estado Pago', 'Estado Envio', 'Guia']
      ];
      pedidosCacheDashboard.forEach(p => {
        filas.push([
          p._id || '',
          p.usuario?.nombre || 'Cliente Zen',
          p.usuario?.correo || '',
          formatearFechaCorta(p.createdAt),
          Number(p.total || 0).toFixed(2),
          p.pago?.estado || 'Pendiente',
          p.envio?.estado || 'Pendiente',
          p.envio?.numero_guia || ''
        ]);
      });
      const csv = filas.map(f => f.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `reporte_zenspace_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    };
  }

  if (kpiVentasDia) cargarDashboard();

  // ==========================================
  // 2. GESTIÓN DE PRODUCTOS (productos.html)
  // ==========================================
  const tablaCuerpo = document.getElementById('cuerpo-tabla-productos');
  const modalCrear = document.getElementById('modal-crear-producto');
  const tituloModal = document.getElementById('titulo-modal-producto');
  const btnAbrirModal = document.getElementById('btn-abrir-modal-crear');
  const btnCerrarModal = document.getElementById('btn-cerrar-modal');
  const btnCancelarModal = document.getElementById('btn-cancelar-modal');
  const formCrear = document.getElementById('form-crear-producto');
  const selectCategoria = document.getElementById('campo-categoria');
  const inputBuscador = document.getElementById('buscador-admin-prods');
  const campoIdEditar = document.getElementById('campo-id-editar');

  let productosLista = [];

  async function cargarCategorias() {
    if (!selectCategoria) return;
    try {
      const res = await fetch(`${API_URL}/categorias`);
      if (!res.ok) return;
      const categorias = await res.json();
      selectCategoria.innerHTML = '<option value="">Selecciona una categoría</option>';
      categorias.forEach(cat => {
        const opt = document.createElement('option');
        opt.value = cat._id;
        opt.textContent = cat.nombre;
        selectCategoria.appendChild(opt);
      });
    } catch (err) {
      console.error('Error al cargar categorías en admin:', err);
    }
  }

  function renderizarTabla(productos) {
    if (!tablaCuerpo) return;

    if (productos.length === 0) {
      tablaCuerpo.innerHTML = `
        <tr>
          <td colspan="7" style="text-align:center; padding:30px; color:#888;">
            No se encontraron productos registrados en la base de datos.
          </td>
        </tr>
      `;
      return;
    }

    tablaCuerpo.innerHTML = productos.map(prod => {
      const img = normalizarImagenAdmin(prod.imagen_url);
      const catNombre = prod.categoria?.nombre || 'General';
      const precio = Number(prod.precio || 0).toFixed(2);
      const estado = prod.estado !== false;
      const stock = prod.stock ?? 0;

      return `
        <tr style="border-bottom:1px solid #F0ECE4; transition:background 0.15s;">
          <td style="padding:10px;">
            <img src="${img}" alt="${prod.nombre}" style="width:44px; height:44px; object-fit:contain; border-radius:6px; background:#F8F6F2; padding:2px;">
          </td>
          <td style="padding:10px; font-weight:600; color:#1a1a1a;">
            ${prod.nombre}
            <div style="font-size:11px; color:#888; font-weight:normal;">SKU: ${prod._id}</div>
          </td>
          <td style="padding:10px; color:#555;">
            <span style="background:#F2EFE9; padding:3px 8px; border-radius:12px; font-size:12px;">${catNombre}</span>
          </td>
          <td style="padding:10px; font-weight:700; color:#2D3E33;">$${precio}</td>
          <td style="padding:10px; color:${stock > 0 ? '#137333' : '#C5221F'}; font-weight:600;">${stock} uds</td>
          <td style="padding:10px;">
            <span style="background:${estado ? '#E6F4EA' : '#FCE8E6'}; color:${estado ? '#137333' : '#C5221F'}; padding:3px 8px; border-radius:12px; font-size:12px; font-weight:600;">
              ${estado ? 'Activo' : 'Inactivo'}
            </span>
          </td>
          <td style="padding:10px; text-align:center; white-space:nowrap;">
            <button class="btn-editar-prod" data-id="${prod._id}" style="border:none; background:#E8F0FE; color:#1d3f72; padding:6px 10px; border-radius:6px; cursor:pointer; font-size:13px; margin-right:6px;" title="Editar producto">
              <i class="bi bi-pencil"></i>
            </button>
            <button class="btn-eliminar-prod" data-id="${prod._id}" style="border:none; background:#FCE8E6; color:#C5221F; padding:6px 10px; border-radius:6px; cursor:pointer; font-size:13px;" title="Eliminar producto">
              <i class="bi bi-trash"></i>
            </button>
          </td>
        </tr>
      `;
    }).join('');

    tablaCuerpo.querySelectorAll('.btn-editar-prod').forEach(btn => {
      btn.onclick = async () => {
        const prod = productosLista.find(p => String(p._id) === String(btn.dataset.id));
        if (!prod || !modalCrear) return;
        await cargarCategorias();
        if (campoIdEditar) campoIdEditar.value = prod._id;
        if (tituloModal) tituloModal.innerHTML = '<i class="bi bi-pencil-square"></i> Editar Producto';
        document.getElementById('campo-nombre').value = prod.nombre || '';
        document.getElementById('campo-categoria').value = prod.categoria?._id || prod.categoria || '';
        document.getElementById('campo-precio').value = prod.precio ?? 0;
        document.getElementById('campo-stock').value = prod.stock ?? 0;
        document.getElementById('campo-estado').value = prod.estado !== false ? 'true' : 'false';
        document.getElementById('campo-imagen').value = prod.imagen_url || 'images/silla.png';
        document.getElementById('campo-descripcion').value = prod.descripcion || '';
        modalCrear.style.display = 'flex';
      };
    });

    tablaCuerpo.querySelectorAll('.btn-eliminar-prod').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.dataset.id;
        if (!confirm('¿Estás seguro de que deseas eliminar este producto?')) return;
        try {
          const res = await fetch(`${API_URL}/productos/${id}`, { method: 'DELETE' });
          if (res.ok) cargarProductosAdmin();
          else alert('Error al eliminar el producto.');
        } catch (err) {
          console.error(err);
          alert('Error de conexión.');
        }
      };
    });
  }

  async function cargarProductosAdmin() {
    if (!tablaCuerpo) return;
    try {
      const res = await fetch(`${API_URL}/productos`);
      if (!res.ok) throw new Error('Error al consultar productos');
      productosLista = await res.json();
      renderizarTabla(productosLista);
    } catch (err) {
      console.error('Error al cargar productos en admin:', err);
      tablaCuerpo.innerHTML = `
        <tr>
          <td colspan="7" style="text-align:center; padding:30px; color:#C5221F;">
            Error al conectar con la base de datos MongoDB. Asegúrate de que el servidor Node esté activo.
          </td>
        </tr>
      `;
    }
  }

  if (inputBuscador) {
    inputBuscador.oninput = () => {
      const q = inputBuscador.value.trim().toLowerCase();
      const filtrados = productosLista.filter(p =>
        (p.nombre || '').toLowerCase().includes(q) ||
        (p._id || '').toLowerCase().includes(q) ||
        (p.categoria?.nombre || '').toLowerCase().includes(q)
      );
      renderizarTabla(filtrados);
    };
  }

  if (btnAbrirModal && modalCrear) {
    btnAbrirModal.onclick = () => {
      if (campoIdEditar) campoIdEditar.value = '';
      if (tituloModal) tituloModal.innerHTML = '<i class="bi bi-box-seam"></i> Nuevo Producto ZenSpace';
      if (formCrear) formCrear.reset();
      modalCrear.style.display = 'flex';
      cargarCategorias();
    };
  }

  function cerrarModal() {
    if (modalCrear) {
      modalCrear.style.display = 'none';
      if (formCrear) formCrear.reset();
      if (campoIdEditar) campoIdEditar.value = '';
    }
  }

  if (btnCerrarModal) btnCerrarModal.onclick = cerrarModal;
  if (btnCancelarModal) btnCancelarModal.onclick = cerrarModal;

  document.querySelectorAll('.btn-img-sug').forEach(btn => {
    btn.onclick = () => {
      const campoImg = document.getElementById('campo-imagen');
      if (campoImg) campoImg.value = btn.dataset.val;
    };
  });

  if (formCrear) {
    formCrear.onsubmit = async (e) => {
      e.preventDefault();
      const idEditar = campoIdEditar?.value.trim();
      const nombre = document.getElementById('campo-nombre')?.value.trim();
      const categoria = document.getElementById('campo-categoria')?.value;
      const precio = parseFloat(document.getElementById('campo-precio')?.value) || 0;
      const stock = parseInt(document.getElementById('campo-stock')?.value, 10) || 0;
      const estado = document.getElementById('campo-estado')?.value === 'true';
      const imagen_url = document.getElementById('campo-imagen')?.value.trim() || 'images/silla.png';
      const descripcion = document.getElementById('campo-descripcion')?.value.trim();

      if (!nombre || !categoria) {
        alert('Por favor completa todos los campos obligatorios (*)');
        return;
      }

      const payload = { nombre, categoria, precio, stock, estado, imagen_url, descripcion };
      const url = idEditar ? `${API_URL}/productos/${idEditar}` : `${API_URL}/productos`;
      const method = idEditar ? 'PUT' : 'POST';

      try {
        const res = await fetch(url, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (!res.ok) {
          const errData = await res.json();
          alert(errData.error || 'Error al guardar el producto');
          return;
        }
        alert(idEditar ? '¡Producto actualizado exitosamente!' : '¡Producto creado exitosamente!');
        cerrarModal();
        cargarProductosAdmin();
      } catch (err) {
        console.error('Error al guardar producto:', err);
        alert('Error al conectar con el servidor.');
      }
    };
  }

  if (tablaCuerpo) {
    cargarCategorias();
    cargarProductosAdmin();
  }

  // ==========================================
  // 3. GESTIÓN DE PEDIDOS (pedidos.html)
  // ==========================================
  const cuerpoPedidos = document.getElementById('cuerpo-tabla-pedidos');
  const buscadorPedidos = document.getElementById('buscador-pedidos-admin');
  const filtroPago = document.getElementById('filtro-pago-pedidos');
  const filtroEnvio = document.getElementById('filtro-envio-pedidos');
  const contadorRegistros = document.getElementById('contador-registros-pedidos');
  const textoPag = document.getElementById('texto-paginacion-pedidos');
  const btnPagAnt = document.getElementById('btn-pag-ant');
  const btnPagSig = document.getElementById('btn-pag-sig');

  const modalPedido = document.getElementById('modal-pedido-admin');
  const btnCerrarModalPedido = document.getElementById('btn-cerrar-modal-pedido');
  const btnCancelarModalPedido = document.getElementById('btn-cancelar-modal-pedido');
  const formActualizarPedido = document.getElementById('form-actualizar-pedido');

  let pedidosLista = [];
  let paginaActual = 1;
  const porPagina = 8;

  function renderizarPedidos() {
    if (!cuerpoPedidos) return;

    const q = (buscadorPedidos?.value || '').trim().toLowerCase();
    const fp = (filtroPago?.value || 'todos').toLowerCase();
    const fe = (filtroEnvio?.value || 'todos').toLowerCase();

    const filtrados = pedidosLista.filter(p => {
      const id = String(p._id || '').toLowerCase();
      const cliente = (p.usuario?.nombre || '').toLowerCase();
      const estPago = (p.pago?.estado || 'Pendiente').toLowerCase();
      const estEnvio = (p.envio?.estado || 'Pendiente').toLowerCase();

      const okTexto = !q || id.includes(q) || cliente.includes(q);
      const okPago = fp === 'todos' ||
        (fp === 'aprobado' && (estPago.includes('aprobad') || estPago.includes('completad'))) ||
        estPago.includes(fp);
      const okEnvio = fe === 'todos' || estEnvio.includes(fe);

      return okTexto && okPago && okEnvio;
    });

    const totalPags = Math.max(1, Math.ceil(filtrados.length / porPagina));
    if (paginaActual > totalPags) paginaActual = totalPags;
    const inicio = (paginaActual - 1) * porPagina;
    const slice = filtrados.slice(inicio, inicio + porPagina);

    if (contadorRegistros) {
      contadorRegistros.textContent = filtrados.length === 0
        ? 'Mostrando 0 registros'
        : `Mostrando ${inicio + 1} a ${inicio + slice.length} de ${filtrados.length} registros`;
    }
    if (textoPag) textoPag.textContent = `${paginaActual} de ${totalPags}`;

    if (slice.length === 0) {
      cuerpoPedidos.innerHTML = `
        <tr>
          <td colspan="7" style="text-align:center; padding:30px; color:#888;">
            No se encontraron pedidos con esos filtros.
          </td>
        </tr>
      `;
      return;
    }

    cuerpoPedidos.innerHTML = slice.map(p => {
      const idCorto = `#${String(p._id || '').slice(-4).toUpperCase()}`;
      const cliente = p.usuario?.nombre || 'Cliente Zen';
      const fecha = formatearFechaCorta(p.createdAt);
      const total = Number(p.total || 0).toFixed(2);
      const estPago = p.pago?.estado || 'Pendiente';
      const estEnvio = p.envio?.estado || 'Pendiente';

      return `
        <tr>
          <td class="identificador_pedido">${idCorto}</td>
          <td>${cliente}</td>
          <td>${fecha}</td>
          <td class="valor_total">$${total}</td>
          <td><span class="estado_pago ${obtenerClasePago(estPago)}">${estPago}</span></td>
          <td class="logistica ${obtenerClaseLogistica(estEnvio)}">${estEnvio}</td>
          <td class="acciones_pedido">
            <button class="boton_accion btn-ver-pedido" data-id="${p._id}" title="Ver / Editar Pedido">
              <i class="bi bi-pencil"></i>
            </button>
          </td>
        </tr>
      `;
    }).join('');

    cuerpoPedidos.querySelectorAll('.btn-ver-pedido').forEach(btn => {
      btn.onclick = () => abrirModalPedido(btn.dataset.id);
    });
  }

  function abrirModalPedido(id) {
    const p = pedidosLista.find(item => String(item._id) === String(id));
    if (!p || !modalPedido) return;

    document.getElementById('modal-pedido-titulo').textContent = `Pedido #${String(p._id).slice(-6).toUpperCase()}`;
    document.getElementById('pedido-id-actualizar').value = p._id;
    document.getElementById('pedido-estado-pago').value = p.pago?.estado || 'Pendiente';
    document.getElementById('pedido-estado-envio').value = p.envio?.estado || 'Pendiente';
    document.getElementById('pedido-numero-guia').value = p.envio?.numero_guia || '';

    const itemsHTML = (p.items || []).map(it =>
      `<li>${it.cantidad}x ${it.producto} — <strong>$${Number(it.precio_unitario || 0).toFixed(2)}</strong></li>`
    ).join('');

    document.getElementById('modal-pedido-detalle').innerHTML = `
      <p><strong>Cliente:</strong> ${p.usuario?.nombre || 'Cliente Zen'} (${p.usuario?.correo || 'Sin correo'})</p>
      <p><strong>Total:</strong> $${Number(p.total || 0).toFixed(2)} · <strong>Método:</strong> ${p.pago?.metodo || 'ePayco'}</p>
      <p><strong>Fecha:</strong> ${formatearFechaCorta(p.createdAt)}</p>
      <div style="margin-top:8px; background:#f8fafc; padding:10px; border-radius:8px; border:1px solid #e5e7eb;">
        <strong>Productos:</strong>
        <ul style="margin:6px 0 0 18px;">${itemsHTML}</ul>
      </div>
    `;

    modalPedido.style.display = 'flex';
  }

  function cerrarModalPedido() {
    if (modalPedido) modalPedido.style.display = 'none';
  }

  if (btnCerrarModalPedido) btnCerrarModalPedido.onclick = cerrarModalPedido;
  if (btnCancelarModalPedido) btnCancelarModalPedido.onclick = cerrarModalPedido;

  if (formActualizarPedido) {
    formActualizarPedido.onsubmit = async (e) => {
      e.preventDefault();
      const id = document.getElementById('pedido-id-actualizar').value;
      const estado_pago = document.getElementById('pedido-estado-pago').value;
      const estado_envio = document.getElementById('pedido-estado-envio').value;
      const numero_guia = document.getElementById('pedido-numero-guia').value.trim();

      try {
        await Promise.all([
          fetch(`${API_URL}/pedidos/${id}/pago`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ estado_pago })
          }),
          fetch(`${API_URL}/pedidos/${id}/envio`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ estado_envio, numero_guia })
          })
        ]);
        alert('Pedido actualizado correctamente.');
        cerrarModalPedido();
        cargarPedidosAdmin();
      } catch (err) {
        console.error(err);
        alert('Error al actualizar el pedido.');
      }
    };
  }

  async function cargarPedidosAdmin() {
    if (!cuerpoPedidos) return;
    try {
      const res = await fetch(`${API_URL}/pedidos`);
      if (!res.ok) throw new Error('Error al consultar pedidos');
      const data = await res.json();
      pedidosLista = Array.isArray(data)
        ? data.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
        : [];
      renderizarPedidos();
    } catch (err) {
      console.error('Error al cargar pedidos en admin:', err);
      cuerpoPedidos.innerHTML = `
        <tr>
          <td colspan="7" style="text-align:center; padding:30px; color:#C5221F;">
            Error al conectar con la API de pedidos.
          </td>
        </tr>
      `;
    }
  }

  if (buscadorPedidos) buscadorPedidos.oninput = () => { paginaActual = 1; renderizarPedidos(); };
  if (filtroPago) filtroPago.onchange = () => { paginaActual = 1; renderizarPedidos(); };
  if (filtroEnvio) filtroEnvio.onchange = () => { paginaActual = 1; renderizarPedidos(); };
  if (btnPagAnt) btnPagAnt.onclick = () => { if (paginaActual > 1) { paginaActual--; renderizarPedidos(); } };
  if (btnPagSig) btnPagSig.onclick = () => { paginaActual++; renderizarPedidos(); };

  if (cuerpoPedidos) cargarPedidosAdmin();
});

document.addEventListener('DOMContentLoaded', () => {
  const usuarioBox = document.querySelector('.usario');
  if (!usuarioBox) return;

  // 1. Mostrar nombre real si hay sesión iniciada
  const spanNombre = usuarioBox.querySelector('span');
  try {
    const u = JSON.parse(localStorage.getItem('zenspace-usuario') || 'null');
    if (u && u.nombre && spanNombre) {
      spanNombre.textContent = u.nombre;
    }
  } catch (e) {}

  // 2. Crear menú desplegable al hacer clic
  usuarioBox.style.position = 'relative';
  usuarioBox.style.cursor = 'pointer';

  const menu = document.createElement('div');
  menu.style.cssText = `
    display: none;
    position: absolute;
    top: 100%;
    right: 0;
    margin-top: 8px;
    background: #fff;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    box-shadow: 0 10px 25px rgba(0,0,0,0.1);
    min-width: 170px;
    z-index: 9999;
    overflow: hidden;
  `;

  menu.innerHTML = `
    <a href="/index.html" style="display:flex; align-items:center; gap:8px; padding:10px 14px; color:#1f2937; text-decoration:none; font-size:13px;">
      <i class="bi bi-shop"></i> Ver Tienda
    </a>
    <button id="btn-cerrar-sesion-admin" style="width:100%; display:flex; align-items:center; gap:8px; padding:10px 14px; background:none; border:none; border-top:1px solid #f3f4f6; color:#dc2626; font-size:13px; cursor:pointer; text-align:left;">
      <i class="bi bi-box-arrow-right"></i> Cerrar sesión
    </button>
  `;

  usuarioBox.appendChild(menu);

  // Abrir / cerrar menú
  usuarioBox.addEventListener('click', (e) => {
    if (e.target.closest('#btn-cerrar-sesion-admin') || e.target.closest('a')) return;
    menu.style.display = menu.style.display === 'block' ? 'none' : 'block';
  });

  document.addEventListener('click', (e) => {
    if (!usuarioBox.contains(e.target)) menu.style.display = 'none';
  });

  // Acción de cerrar sesión
  menu.querySelector('#btn-cerrar-sesion-admin').addEventListener('click', () => {
    localStorage.removeItem('zenspace-usuario');
    localStorage.removeItem('zenspace-token');
    window.location.href = '/login.html';
  });
});

// --- NOTIFICACIONES / NOVEDADES (CAMPANA ADMIN) ---
document.addEventListener('DOMContentLoaded', async () => {
  const iconoBell = document.querySelector('.bi-bell, .bi-bell-fill');
  if (!iconoBell) return;

  const campanaBox = iconoBell.closest('div, button, a') || iconoBell.parentElement;
  if (!campanaBox) return;

  campanaBox.style.position = 'relative';
  campanaBox.style.cursor = 'pointer';

  // Buscar el puntito rojo si existe en el HTML
  const puntoRojo = campanaBox.querySelector('span, .badge, .punto, .dot, .notificacion-punto');

  // Crear menú desplegable de novedades
  const panel = document.createElement('div');
  panel.style.cssText = `
    display: none;
    position: absolute;
    top: 100%;
    right: 0;
    margin-top: 10px;
    background: #fff;
    border: 1px solid #e5e7eb;
    border-radius: 10px;
    box-shadow: 0 12px 28px rgba(0,0,0,0.12);
    width: 280px;
    z-index: 9999;
    overflow: hidden;
  `;

  panel.innerHTML = `
    <div style="padding:10px 14px; border-bottom:1px solid #f3f4f6; display:flex; justify-content:space-between; align-items:center;">
      <strong style="font-size:13px; color:#1f2937;">Novedades</strong>
      <span id="contador-novedades" style="font-size:11px; color:#6b7280;">Cargando...</span>
    </div>
    <div id="lista-novedades" style="max-height:260px; overflow-y:auto;">
      <p style="padding:14px; margin:0; font-size:12px; color:#888; text-align:center;">Consultando pedidos...</p>
    </div>
    <a href="/admin/pedidos.html" style="display:block; text-align:center; padding:9px; border-top:1px solid #f3f4f6; font-size:12px; font-weight:600; color:#2D3E33; text-decoration:none; background:#F9F7F4;">
      Ver todos los pedidos
    </a>
  `;

  campanaBox.appendChild(panel);

  // Abrir / cerrar al hacer clic
  campanaBox.addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    panel.style.display = panel.style.display === 'block' ? 'none' : 'block';
  });

  document.addEventListener('click', (e) => {
    if (!campanaBox.contains(e.target)) panel.style.display = 'none';
  });

  // Consultar pedidos reales en MongoDB
  try {
    const res = await fetch('/api/pedidos');
    if (!res.ok) return;
    const pedidos = await res.json();

    // Filtrar pedidos recientes / pendientes
    const pendientes = Array.isArray(pedidos)
      ? pedidos.filter(p => !/entregado|cancelado/i.test(p.estado_envio || p.estado || ''))
      : [];

    const contadorEl = panel.querySelector('#contador-novedades');
    const listaEl = panel.querySelector('#lista-novedades');

    if (pendientes.length === 0) {
      if (puntoRojo) puntoRojo.style.display = 'none';
      contadorEl.textContent = 'Al día';
      listaEl.innerHTML = '<p style="padding:16px; margin:0; font-size:12px; color:#6b7280; text-align:center;">No hay pedidos pendientes.</p>';
      return;
    }

    if (puntoRojo) puntoRojo.style.display = '';
    contadorEl.textContent = `${pendientes.length} ${pendientes.length === 1 ? 'nuevo' : 'nuevos'}`;

    listaEl.innerHTML = pendientes.slice(0, 5).map(p => {
      const idCorto = (p._id || '').slice(-4).toUpperCase();
      const cliente = p.nombre_cliente || p.cliente || (p.usuario && p.usuario.nombre) || 'Cliente';
      const total = p.total ? `$${Number(p.total).toFixed(2)}` : '';
      return `
        <a href="/admin/pedidos.html" style="display:block; padding:10px 14px; border-bottom:1px solid #f3f4f6; text-decoration:none; color:#1f2937;">
          <div style="display:flex; justify-content:space-between; font-size:12px; font-weight:600;">
            <span>Pedido #${idCorto}</span>
            <span style="color:#849b87;">${total}</span>
          </div>
          <div style="font-size:11px; color:#6b7280; margin-top:2px;">
            ${cliente} · ${p.estado_envio || p.estado || 'Pendiente'}
          </div>
        </a>
      `;
    }).join('');
  } catch (err) {
    console.error('Error cargando novedades:', err);
  }
});
// --- MINI-KPIs REALES EN PRODUCTOS.HTML ---
document.addEventListener('DOMContentLoaded', async () => {
  const elActivos = document.getElementById('kpi-prod-activos');
  const elCategorias = document.getElementById('kpi-prod-categorias');
  const elStockBajo = document.getElementById('kpi-prod-stock-bajo');
  if (!elActivos && !elCategorias && !elStockBajo) return;

  try {
    const res = await fetch('/api/productos');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const productos = await res.json();
    if (!Array.isArray(productos)) throw new Error('Respuesta no es un arreglo');

    const activos = productos.filter(p => p.estado !== false && p.disponible !== false).length;
    const stockBajo = productos.filter(p => Number(p.stock || 0) < 10).length;
    const categoriasUnicas = [...new Set(
      productos
        .map(p => (typeof p.categoria === 'object' ? p.categoria?.nombre : p.categoria))
        .filter(Boolean)
    )];

    if (elActivos) {
      elActivos.textContent = `${activos} ${activos === 1 ? 'producto activo' : 'productos activos'}`;
    }
    if (elCategorias) {
      elCategorias.textContent = `${categoriasUnicas.length} (${categoriasUnicas.slice(0, 3).join(' · ')})`;
    }
    if (elStockBajo) {
      elStockBajo.textContent = stockBajo > 0
        ? `${stockBajo} con stock bajo (< 10)`
        : 'Todo el stock al día';
    }
  } catch (err) {
    console.error('Error cargando mini-KPIs de productos:', err);
    if (elActivos) elActivos.textContent = 'Sin conexión';
    if (elCategorias) elCategorias.textContent = 'Sin conexión';
    if (elStockBajo) elStockBajo.textContent = 'Sin conexión';
  }
});
// --- MINI-KPIs REALES EN PEDIDOS.HTML ---
document.addEventListener('DOMContentLoaded', async () => {
  const elTotal = document.getElementById('kpi-ped-total');
  const elPendientes = document.getElementById('kpi-ped-pendientes');
  const elIngresos = document.getElementById('kpi-ped-ingresos');
  if (!elTotal && !elPendientes && !elIngresos) return;

  try {
    const res = await fetch('/api/pedidos');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const pedidos = await res.json();
    if (!Array.isArray(pedidos)) throw new Error('Respuesta inválida');

    const totalPedidos = pedidos.length;
    const pendientes = pedidos.filter(p => !/entregado|cancelado/i.test(p.estado_envio || p.estado || '')).length;
    const ingresos = pedidos.reduce((sum, p) => {
      const esCancelado = /cancelado/i.test(p.estado_pago || p.estado_envio || '');
      return esCancelado ? sum : sum + Number(p.total || 0);
    }, 0);

    if (elTotal) elTotal.textContent = `${totalPedidos} ${totalPedidos === 1 ? 'pedido registrado' : 'pedidos registrados'}`;
    if (elPendientes) elPendientes.textContent = pendientes > 0 ? `${pendientes} pendiente${pendientes === 1 ? '' : 's'}` : 'Todo despachado';
    if (elIngresos) elIngresos.textContent = `$${ingresos.toFixed(2)}`;
  } catch (err) {
    console.error('Error cargando mini-KPIs de pedidos:', err);
    if (elTotal) elTotal.textContent = 'Sin conexión';
    if (elPendientes) elPendientes.textContent = 'Sin conexión';
    if (elIngresos) elIngresos.textContent = 'Sin conexión';
  }
});

// =========================================================
// 1. GESTIÓN DE CLIENTES (USUARIOS.HTML)
// =========================================================
document.addEventListener('DOMContentLoaded', () => {
  const tbody = document.getElementById('cuerpo-tabla-usuarios');
  if (!tbody) return;

  const buscador = document.getElementById('buscador-usuarios-admin');
  const filtroEstado = document.getElementById('filtro-estado-usuarios');
  const kpiTotal = document.getElementById('kpi-usr-total');
  const kpiActivos = document.getElementById('kpi-usr-activos');
  const kpiBloqueados = document.getElementById('kpi-usr-bloqueados');

  let usuariosGlobal = [];

  async function cargarUsuarios() {
    try {
      const res = await fetch('/api/usuarios');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      usuariosGlobal = Array.isArray(data) ? data : (data.usuarios || []);
      actualizarKPIsUsuarios();
      renderUsuarios();
    } catch (err) {
      console.error('Error cargando usuarios:', err);
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px; color:#a94442;">No se pudo conectar con <code>/api/usuarios</code>. Verifica la ruta en tu backend.</td></tr>';
    }
  }

  function actualizarKPIsUsuarios() {
    const total = usuariosGlobal.length;
    const bloqueados = usuariosGlobal.filter(u => u.bloqueado === true || u.estado === 'bloqueado').length;
    const activos = total - bloqueados;

    if (kpiTotal) kpiTotal.textContent = `${total} ${total === 1 ? 'usuario' : 'usuarios'}`;
    if (kpiActivos) kpiActivos.textContent = `${activos} ${activos === 1 ? 'activa' : 'activas'}`;
    if (kpiBloqueados) kpiBloqueados.textContent = `${bloqueados} ${bloqueados === 1 ? 'bloqueado' : 'bloqueados'}`;
  }

  function renderUsuarios() {
    const q = (buscador?.value || '').toLowerCase().trim();
    const est = filtroEstado?.value || 'todos';

    const filtrados = usuariosGlobal.filter(u => {
      const texto = `${u.nombre || ''} ${u.correo || u.email || ''}`.toLowerCase();
      const estaBloqueado = u.bloqueado === true || u.estado === 'bloqueado';
      const coincideTexto = !q || texto.includes(q);
      const coincideEstado =
        est === 'todos' ||
        (est === 'bloqueado' && estaBloqueado) ||
        (est === 'activo' && !estaBloqueado);
      return coincideTexto && coincideEstado;
    });

    if (filtrados.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px; color:#6c756e;">No hay usuarios que coincidan con el filtro.</td></tr>';
      return;
    }

    tbody.innerHTML = filtrados.map(u => {
      const id = u._id || u.id;
      const nombre = u.nombre || 'Sin nombre';
      const correo = u.correo || u.email || '-';
      const rol = u.rol || 'cliente';
      const puntos = Number(u.puntos || u.puntos_zen || 0);
      const bloqueado = u.bloqueado === true || u.estado === 'bloqueado';

      return `
        <tr>
          <td><strong>${nombre}</strong></td>
          <td>${correo}</td>
          <td style="text-transform:capitalize;">${rol}</td>
          <td>${puntos} pts</td>
          <td>
            <span class="estado_pago ${bloqueado ? 'revisado' : 'aprobado'}">
              ${bloqueado ? 'Bloqueado' : 'Activo'}
            </span>
          </td>
          <td class="acciones_pedido">
            <button type="button" class="boton_accion btn-toggle-bloqueo" data-id="${id}" data-bloqueado="${bloqueado}" title="${bloqueado ? 'Desbloquear cuenta' : 'Bloquear cuenta'}">
              <i class="bi ${bloqueado ? 'bi-unlock' : 'bi-slash-circle'}" style="color:${bloqueado ? '#2d5a3b' : '#b85c5c'};"></i>
            </button>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-toggle-bloqueo').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id;
        const nuevoBloqueo = btn.dataset.bloqueado !== 'true';
        const accion = nuevoBloqueo ? 'bloquear' : 'desbloquear';
        if (!confirm(`¿Seguro que deseas ${accion} este usuario?`)) return;

        try {
          const res = await fetch(`/api/usuarios/${id}/bloqueo`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ bloqueado: nuevoBloqueo })
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          cargarUsuarios();
        } catch (err) {
          alert(`No se pudo ${accion} el usuario. Revisa la ruta PATCH /api/usuarios/:id/bloqueo en tu servidor.`);
          console.error(err);
        }
      });
    });
  }

  buscador?.addEventListener('input', renderUsuarios);
  filtroEstado?.addEventListener('change', renderUsuarios);
  cargarUsuarios();
});

// =========================================================
// 2. MODERACIÓN DE RESEÑAS (RESENAS.HTML)
// =========================================================
document.addEventListener('DOMContentLoaded', () => {
  const tbody = document.getElementById('cuerpo-tabla-resenas');
  if (!tbody) return;

  const buscador = document.getElementById('buscador-resenas-admin');
  const filtroEstrellas = document.getElementById('filtro-estrellas-resenas');
  const kpiTotal = document.getElementById('kpi-res-total');
  const kpiPromedio = document.getElementById('kpi-res-promedio');
  const kpiBajas = document.getElementById('kpi-res-bajas');

  let resenasGlobal = [];

  async function cargarResenas() {
    try {
      const res = await fetch('/api/resenas');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      resenasGlobal = Array.isArray(data) ? data : (data.resenas || []);
      actualizarKPIsResenas();
      renderResenas();
    } catch (err) {
      console.error('Error cargando reseñas:', err);
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px; color:#a94442;">No se pudo conectar con <code>/api/resenas</code>. Verifica la ruta en tu backend.</td></tr>';
    }
  }

  function actualizarKPIsResenas() {
    const total = resenasGlobal.length;
    const suma = resenasGlobal.reduce((acc, r) => acc + Number(r.calificacion || r.estrellas || 0), 0);
    const promedio = total > 0 ? (suma / total).toFixed(1) : '0.0';
    const bajas = resenasGlobal.filter(r => Number(r.calificacion || r.estrellas || 0) <= 2).length;

    if (kpiTotal) kpiTotal.textContent = `${total} ${total === 1 ? 'reseña' : 'reseñas'}`;
    if (kpiPromedio) kpiPromedio.textContent = `${promedio} / 5.0`;
    if (kpiBajas) kpiBajas.textContent = `${bajas} por revisar`;
  }

  function renderResenas() {
    const q = (buscador?.value || '').toLowerCase().trim();
    const est = filtroEstrellas?.value || 'todos';

    const filtradas = resenasGlobal.filter(r => {
      const prod = (r.producto?.nombre || r.nombre_producto || '').toLowerCase();
      const cli = (r.usuario?.nombre || r.cliente || r.nombre || '').toLowerCase();
      const stars = String(r.calificacion || r.estrellas || 0);
      return (!q || prod.includes(q) || cli.includes(q)) && (est === 'todos' || stars === est);
    });

    if (filtradas.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px; color:#6c756e;">No hay reseñas para mostrar.</td></tr>';
      return;
    }

    tbody.innerHTML = filtradas.map(r => {
      const id = r._id || r.id;
      const prod = r.producto?.nombre || r.nombre_producto || 'Producto';
      const cli = r.usuario?.nombre || r.cliente || r.nombre || 'Anónimo';
      const stars = Number(r.calificacion || r.estrellas || 0);
      const comentario = r.comentario || r.texto || '-';
      const fecha = r.fecha ? new Date(r.fecha).toLocaleDateString('es-CO') : '-';

      return `
        <tr>
          <td><strong>${prod}</strong></td>
          <td>${cli}</td>
          <td style="color:#c49031;">${'★'.repeat(stars)}${'☆'.repeat(Math.max(0, 5 - stars))}</td>
          <td style="white-space:normal;">${comentario}</td>
          <td>${fecha}</td>
          <td class="acciones_pedido">
            <button type="button" class="boton_accion btn-eliminar-resena" data-id="${id}" title="Eliminar reseña">
              <i class="bi bi-trash" style="color:#b85c5c;"></i>
            </button>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-eliminar-resena').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('¿Eliminar esta reseña permanentemente?')) return;
        try {
          const res = await fetch(`/api/resenas/${btn.dataset.id}`, { method: 'DELETE' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          cargarResenas();
        } catch (err) {
          alert('No se pudo eliminar la reseña. Revisa la ruta DELETE /api/resenas/:id.');
          console.error(err);
        }
      });
    });
  }

  buscador?.addEventListener('input', renderResenas);
  filtroEstrellas?.addEventListener('change', renderResenas);
  cargarResenas();
});

// =========================================================
// 3. GESTIÓN DE CUPONES (CUPONES.HTML)
// =========================================================
document.addEventListener('DOMContentLoaded', () => {
  const tbody = document.getElementById('cuerpo-tabla-cupones');
  if (!tbody) return;

  const modal = document.getElementById('modal-crear-cupon');
  const btnAbrir = document.getElementById('btn-abrir-modal-cupon');
  const btnCerrar = document.getElementById('btn-cerrar-modal-cupon');
  const btnCancelar = document.getElementById('btn-cancelar-modal-cupon');
  const form = document.getElementById('form-crear-cupon');
  const buscador = document.getElementById('buscador-cupones-admin');
  const filtroEstado = document.getElementById('filtro-estado-cupones');
  const kpiActivos = document.getElementById('kpi-cup-activos');
  const kpiMax = document.getElementById('kpi-cup-max');

  let cuponesGlobal = [];

  const abrirModal = () => { if (modal) modal.style.display = 'flex'; };
  const cerrarModal = () => { if (modal) modal.style.display = 'none'; form?.reset(); };

  btnAbrir?.addEventListener('click', abrirModal);
  btnCerrar?.addEventListener('click', cerrarModal);
  btnCancelar?.addEventListener('click', cerrarModal);

  async function cargarCupones() {
    try {
      const res = await fetch('/api/cupones');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      cuponesGlobal = Array.isArray(data) ? data : (data.cupones || []);
      actualizarKPIsCupones();
      renderCupones();
    } catch (err) {
      console.error('Error cargando cupones:', err);
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px; color:#a94442;">No se pudo conectar con <code>/api/cupones</code>. Verifica la ruta en tu backend.</td></tr>';
    }
  }

  function actualizarKPIsCupones() {
    const hoy = new Date().setHours(0, 0, 0, 0);
    const activos = cuponesGlobal.filter(c => new Date(c.vencimiento).getTime() >= hoy);
    const maxDesc = cuponesGlobal.reduce((m, c) => Math.max(m, Number(c.descuento || 0)), 0);

    if (kpiActivos) kpiActivos.textContent = `${activos.length} ${activos.length === 1 ? 'activo' : 'activos'}`;
    if (kpiMax) kpiMax.textContent = `${maxDesc}%`;
  }

  function renderCupones() {
    const q = (buscador?.value || '').toLowerCase().trim();
    const est = filtroEstado?.value || 'todos';
    const hoy = new Date().setHours(0, 0, 0, 0);

    const filtrados = cuponesGlobal.filter(c => {
      const exp = new Date(c.vencimiento).getTime() < hoy;
      const coincideTexto = !q || (c.codigo || '').toLowerCase().includes(q);
      const coincideEstado =
        est === 'todos' ||
        (est === 'activo' && !exp) ||
        (est === 'expirado' && exp);
      return coincideTexto && coincideEstado;
    });

    if (filtrados.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px; color:#6c756e;">No hay cupones registrados.</td></tr>';
      return;
    }

    tbody.innerHTML = filtrados.map(c => {
      const id = c._id || c.id;
      const exp = new Date(c.vencimiento).getTime() < hoy;
      const fecha = c.vencimiento ? new Date(c.vencimiento).toLocaleDateString('es-CO') : '-';

      return `
        <tr>
          <td><strong class="identificador_pedido">${c.codigo}</strong></td>
          <td>${c.descuento}%</td>
          <td>${c.usos || 0}</td>
          <td>${fecha}</td>
          <td>
            <span class="estado_pago ${exp ? 'revisado' : 'aprobado'}">
              ${exp ? 'Expirado' : 'Activo'}
            </span>
          </td>
          <td class="acciones_pedido">
            <button type="button" class="boton_accion btn-eliminar-cupon" data-id="${id}" title="Eliminar cupón">
              <i class="bi bi-trash" style="color:#b85c5c;"></i>
            </button>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-eliminar-cupon').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('¿Eliminar este cupón?')) return;
        try {
          const res = await fetch(`/api/cupones/${btn.dataset.id}`, { method: 'DELETE' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          cargarCupones();
        } catch (err) {
          alert('No se pudo eliminar el cupón.');
          console.error(err);
        }
      });
    });
  }

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const codigo = document.getElementById('cupon-codigo').value.trim().toUpperCase();
    const descuento = Number(document.getElementById('cupon-descuento').value);
    const vencimiento = document.getElementById('cupon-vencimiento').value;

    try {
      const res = await fetch('/api/cupones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codigo, descuento, vencimiento })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      cerrarModal();
      cargarCupones();
    } catch (err) {
      alert('No se pudo guardar el cupón. Revisa la ruta POST /api/cupones en tu backend.');
      console.error(err);
    }
  });

  buscador?.addEventListener('input', renderCupones);
  filtroEstado?.addEventListener('change', renderCupones);
  cargarCupones();
});
// =========================================================
// GRÁFICA MEJORADA DE DASHBOARD (CHART.JS)
// =========================================================
document.addEventListener('DOMContentLoaded', async () => {
  const canvas = document.getElementById('chart-ventas-zen');
  if (!canvas || typeof Chart === 'undefined') return;

  const etiquetas = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const ventasPorDia = [0, 0, 0, 0, 0, 0, 0];
  const puntosPorDia = [0, 0, 0, 0, 0, 0, 0];

  try {
    const res = await fetch('/api/pedidos');
    if (res.ok) {
      const pedidos = await res.json();
      pedidos.forEach(p => {
        const esCancelado = /cancelado/i.test(p.pago?.estado || p.estado_pago || '');
        if (esCancelado) return;

        const fecha = new Date(p.createdAt || p.fecha || Date.now());
        // Convertir getDay() (0=Dom..6=Sáb) a (0=Lun..6=Dom)
        const idx = (fecha.getDay() + 6) % 7;
        const total = Number(p.total || 0);

        ventasPorDia[idx] += Number(total.toFixed(2));
        // Ejemplo: 1 punto Zen por cada $10 (o usa p.puntos_generados si tu modelo lo guarda)
        puntosPorDia[idx] += Math.round(Number(p.puntos_generados ?? (total / 10)));
      });
    }
  } catch (err) {
    console.error('Error cargando datos de la gráfica:', err);
  }

  const ctx = canvas.getContext('2d');
  const gradienteVentas = ctx.createLinearGradient(0, 0, 0, 200);
  gradienteVentas.addColorStop(0, 'rgba(45, 62, 51, 0.20)');
  gradienteVentas.addColorStop(1, 'rgba(45, 62, 51, 0.00)');

  new Chart(ctx, {
    type: 'line',
    data: {
      labels: etiquetas,
      datasets: [
        {
          label: 'Ventas ($)',
          data: ventasPorDia,
          borderColor: '#2D3E33',
          backgroundColor: gradienteVentas,
          borderWidth: 2.5,
          fill: true,
          tension: 0.4,
          pointRadius: 4,
          pointHoverRadius: 6,
          pointBackgroundColor: '#FFFFFF',
          pointBorderColor: '#2D3E33',
          pointBorderWidth: 2
        },
        {
          label: 'Puntos Zen',
          data: puntosPorDia,
          borderColor: '#849B87',
          backgroundColor: 'transparent',
          borderWidth: 2,
          borderDash: [5, 5],
          fill: false,
          tension: 0.4,
          pointRadius: 3.5,
          pointHoverRadius: 6,
          pointBackgroundColor: '#FFFFFF',
          pointBorderColor: '#849B87',
          pointBorderWidth: 2
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            usePointStyle: true,
            pointStyle: 'circle',
            boxWidth: 8,
            padding: 16,
            color: '#6c756e',
            font: { size: 12, family: "'Segoe UI', system-ui, sans-serif" }
          }
        },
        tooltip: {
          backgroundColor: '#2D3E33',
          titleColor: '#F6F3EE',
          bodyColor: '#FFFFFF',
          padding: 10,
          cornerRadius: 8,
          displayColors: true
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: '#6c756e', font: { size: 11 } }
        },
        y: {
          beginAtZero: true,
          border: { display: false },
          grid: { color: '#EDE8E0', borderDash: [3, 3] },
          ticks: { color: '#9aa19c', font: { size: 11 } }
        }
      }
    }
  });
});