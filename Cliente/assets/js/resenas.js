document.addEventListener('DOMContentLoaded', () => {
  const API_URL = (window.location.hostname === 'localhost' && window.location.port === '3000')
    ? '/api'
    : 'http://localhost:3000/api';

  function obtenerIdProductoDesdeHash() {
    const hash = window.location.hash || '';
    const match = hash.match(/#producto=([a-fA-F0-9]{24})/);
    if (match) return match[1];
    const params = new URLSearchParams(window.location.search);
    return params.get('id');
  }

  function estrellasTexto(n) {
    const lleno = Math.round(Number(n) || 0);
    return '★'.repeat(lleno) + '☆'.repeat(5 - lleno);
  }

  function buscarContenedorFichaTecnica() {
    const nodos = document.querySelectorAll('h2, h3, h4, strong, p, div, section');
    for (const el of nodos) {
      if (el.children.length === 0) {
        const txt = (el.textContent || '').trim().toLowerCase();
        if (txt === 'ficha técnica' || txt === 'ficha tecnica') {
          return el.parentElement;
        }
      }
    }
    return null; // <-- Devuelve null para que el while SÍ espere a app.js
  }

  async function inyectarResenas() {
    const productoId = obtenerIdProductoDesdeHash();
    if (!productoId) return;

    // Espera hasta que app.js termine de pintar la Ficha Técnica
    let contenedorFicha = buscarContenedorFichaTecnica();
    let intentos = 0;
    while (!contenedorFicha && intentos < 25) {
      await new Promise(r => setTimeout(r, 150));
      contenedorFicha = buscarContenedorFichaTecnica();
      intentos++;
    }
    if (!contenedorFicha) {
      contenedorFicha = document.getElementById('app-contenido');
    }
    if (!contenedorFicha) return;

    // Evita duplicar si ya está renderizado para el mismo producto
    const existente = document.getElementById('seccion-resenas');
    if (existente && existente.dataset.productoId === productoId) return;
    if (existente) existente.remove();

    const seccion = document.createElement('section');
    seccion.id = 'seccion-resenas';
    seccion.dataset.productoId = productoId;
    seccion.style.cssText = 'margin-top:24px; padding:20px; background:#fff; border-radius:12px; border:1px solid #EBE6DC;';

    seccion.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; border-bottom:1px solid #EBE6DC; padding-bottom:12px; margin-bottom:16px;">
        <h3 style="margin:0; font-size:17px; color:#2D3E33;">Reseñas de clientes</h3>
        <div id="resumen-estrellas" style="font-size:14px; font-weight:600; color:#2D3E33;">Cargando...</div>
      </div>

      <form id="form-resena" style="display:flex; flex-direction:column; gap:10px; margin-bottom:20px;">
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div>
            <label style="display:block; font-size:12px; font-weight:600; margin-bottom:4px; color:#333;">Tu nombre</label>
            <input type="text" id="resena-nombre" required placeholder="Ej: Ana Gómez" style="width:100%; padding:8px 10px; border:1px solid #d1d5db; border-radius:6px; font-size:13px; box-sizing:border-box;">
          </div>
          <div>
            <label style="display:block; font-size:12px; font-weight:600; margin-bottom:4px; color:#333;">Calificación</label>
            <select id="resena-calificacion" style="width:100%; padding:8px 10px; border:1px solid #d1d5db; border-radius:6px; font-size:13px; box-sizing:border-box;">
              <option value="5">★★★★★ (5) Excelente</option>
              <option value="4">★★★★☆ (4) Muy bueno</option>
              <option value="3">★★★☆☆ (3) Bueno</option>
              <option value="2">★★☆☆☆ (2) Regular</option>
              <option value="1">★☆☆☆☆ (1) Malo</option>
            </select>
          </div>
        </div>

        <div>
          <label style="display:block; font-size:12px; font-weight:600; margin-bottom:4px; color:#333;">Comentario</label>
          <textarea id="resena-comentario" rows="2" required placeholder="¿Qué te pareció la calidad y el diseño?" style="width:100%; padding:8px 10px; border:1px solid #d1d5db; border-radius:6px; font-size:13px; resize:vertical; box-sizing:border-box;"></textarea>
        </div>

        <button type="submit" style="align-self:flex-start; background:#849b87; color:#fff; border:none; padding:8px 18px; border-radius:6px; cursor:pointer; font-weight:600; font-size:13px;">
          Publicar reseña
        </button>
      </form>

      <div id="lista-resenas" style="display:flex; flex-direction:column; gap:10px;">
        <p style="color:#888; font-size:13px; margin:0;">Cargando reseñas...</p>
      </div>
    `;

    contenedorFicha.insertAdjacentElement('afterend', seccion);

    const resumenEl = seccion.querySelector('#resumen-estrellas');
    const listaEl = seccion.querySelector('#lista-resenas');
    const formEl = seccion.querySelector('#form-resena');
    const inputNombre = seccion.querySelector('#resena-nombre');

    let usuarioId = null;
    try {
      const u = JSON.parse(localStorage.getItem('zenspace-usuario') || 'null');
      if (u) {
        usuarioId = u._id || u.id || null;
        if (inputNombre && u.nombre) inputNombre.value = u.nombre;
      }
    } catch (e) {}

    function actualizarEstrellasSuperiores(promedio, total) {
      // Solo busca el nodo de texto exacto "(42 reseñas)" para no borrar nunca el HTML del producto
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let nodo;
      while ((nodo = walker.nextNode())) {
        if (nodo.parentElement && nodo.parentElement.closest('#seccion-resenas')) continue;
        if (/\(\d+\s+reseñas?\)/i.test(nodo.nodeValue)) {
          nodo.nodeValue = total > 0
            ? ` ${promedio} (${total} ${total === 1 ? 'reseña' : 'reseñas'})`
            : ` 0.0 (0 reseñas)`;
          break;
        }
      }
    }

    function renderizar(data) {
      const resenas = data.resenas || [];
      const promedio = Number(data.calificacion_promedio || 0).toFixed(1);
      const total = data.total_resenas || resenas.length;

      resumenEl.innerHTML = total > 0
        ? `<span style="color:#d97706;">${estrellasTexto(promedio)}</span> ${promedio} (${total} ${total === 1 ? 'reseña' : 'reseñas'})`
        : 'Sin reseñas aún';

      actualizarEstrellasSuperiores(promedio, total);

      if (resenas.length === 0) {
        listaEl.innerHTML = '<p style="color:#888; font-size:13px; margin:0;">Sé el primero en opinar sobre este producto.</p>';
        return;
      }

      listaEl.innerHTML = resenas.map(r => {
        const fecha = r.createdAt
          ? new Date(r.createdAt).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })
          : '';
        return `
          <article style="padding:12px; background:#F9F7F4; border-radius:8px; border:1px solid #EBE6DC;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
              <strong style="color:#1a1a1a; font-size:13px;">${r.nombre}</strong>
              <span style="font-size:11px; color:#777;">${fecha}</span>
            </div>
            <div style="color:#d97706; font-size:13px; margin-bottom:4px;">${estrellasTexto(r.calificacion)}</div>
            <p style="margin:0; font-size:13px; color:#333; line-height:1.4;">${r.comentario}</p>
          </article>
        `;
      }).join('');
    }

    try {
      const res = await fetch(`${API_URL}/productos/${productoId}/resenas`);
      if (res.ok) {
        renderizar(await res.json());
      } else {
        listaEl.innerHTML = '<p style="color:#888; font-size:13px; margin:0;">Sé el primero en opinar sobre este producto.</p>';
      }
    } catch (err) {
      listaEl.innerHTML = '<p style="color:#C5221F; font-size:13px; margin:0;">Error al cargar las reseñas.</p>';
    }

    formEl.onsubmit = async (e) => {
      e.preventDefault();
      const payload = {
        usuario: usuarioId,
        nombre: inputNombre.value.trim(),
        calificacion: Number(seccion.querySelector('#resena-calificacion').value),
        comentario: seccion.querySelector('#resena-comentario').value.trim()
      };
      try {
        const res = await fetch(`${API_URL}/productos/${productoId}/resenas`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (!res.ok) {
          const errData = await res.json();
          return alert(errData.error || 'No se pudo publicar la reseña.');
        }
        renderizar(await res.json());
        seccion.querySelector('#resena-comentario').value = '';
      } catch (err) {
        alert('Error de conexión con el servidor.');
      }
    };
  }

  inyectarResenas();
  window.addEventListener('hashchange', inyectarResenas);

  async function actualizarCalificacionesTarjetas() {
    const tarjetas = document.querySelectorAll('.card, [class*="producto"], [class*="card"]');
    if (tarjetas.length === 0) return;

    try {
      const res = await fetch(`${API_URL}/productos`);
      if (!res.ok) return;
      const productos = await res.json();
      if (!Array.isArray(productos)) return;

      // Mapa rápido por nombre de producto en minúsculas
      const mapaPromedio = new Map();
      for (const p of productos) {
        const nombre = (p.nombre || '').trim().toLowerCase();
        const prom = Number(p.calificacion_promedio || 0).toFixed(1);
        mapaPromedio.set(nombre, prom);
      }

      // Recorre cada tarjeta y reemplaza solo el nodo de texto "4.9"
      tarjetas.forEach(card => {
        const titulo = card.querySelector('h2, h3, h4');
        if (!titulo) return;
        const nombre = titulo.textContent.trim().toLowerCase();
        if (!mapaPromedio.has(nombre)) return;

        const promReal = mapaPromedio.get(nombre);
        const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
        let nodo;
        while ((nodo = walker.nextNode())) {
          if (/^\s*4\.9\s*$/.test(nodo.nodeValue)) {
            nodo.nodeValue = promReal;
            break;
          }
        }
      });
    } catch (err) {
      console.error('Error actualizando estrellas de tarjetas:', err);
    }
  }

  // Espera breve a que app.js pinte las tarjetas en Inicio/Catálogo
  setTimeout(actualizarCalificacionesTarjetas, 600);
});