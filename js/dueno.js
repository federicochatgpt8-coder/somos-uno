/**
 * Somos Uno – rol DUEÑO.
 *
 *  - Ve todo lo del administrador + facturación (ver metricas.js).
 *  - Botón "🚚 Mis viajes": pasa a la vista de transportista con SUS tareas
 *    (el administrador o él mismo se asigna retiros, traslados, entregas).
 *  - Sección "💰 Finanzas" en Métricas: pedidos de los últimos 12 meses,
 *    ingresos vs gastos, resultado mensual y métricas de gestión.
 *  - Botón "+" flotante para cargar un gasto en la hoja GASTO.
 */

let modoDueno = "GESTION"; // GESTION | VIAJES
let finanzasCache = null;   // { t, datos }
let periodoCostos = "MES";  // MES | MES_ANT | 12M

const CATEGORIAS_GASTO_APP = [
  "GASTO DE OPERACIÓN", "GASTO FIJO", "GASTO ADMINISTRATIVO", "BIENES DE CAPITAL", "INVERSIÓN INICIAL"
];
const CONCEPTOS_GASTO_APP = [
  "Cremación", "Transporte", "Comisiones veterinarias", "Insumos y homenajes", "Sueldos y armado",
  "Alquiler y servicios", "Publicidad y marketing", "Impuestos y trámites", "Inversión / bienes de capital", "Otros"
];
const FORMAS_PAGO_GASTO_APP = ["MERCADO PAGO DE SOMOS UNO", "EFECTIVO", "TRANSFERENCIA"];

function esDueno() {
  return !!(usuarioActual && usuarioActual.esDueno);
}

/* =====================================================================
 *  ARRANQUE: etiqueta, botón de modo y botón "+"
 * ===================================================================== */

const iniciarSistemaSinDueno = iniciarSistema;

iniciarSistema = function () {
  if (esDueno()) usuarioActual.tipo = modoDueno === "VIAJES" ? "TRANSPORTISTA" : "ADMINISTRADOR";
  iniciarSistemaSinDueno();
  ponerControlesDueno();
};

function ponerControlesDueno() {
  const acciones = document.querySelector(".topbar-acciones");
  const viejo = document.getElementById("btnModoDueno");
  if (viejo) viejo.remove();
  const fab = document.getElementById("fabGasto");
  if (fab) fab.remove();

  document.body.classList.toggle("es-dueno", esDueno());
  if (!esDueno()) return;

  document.getElementById("usuario").textContent =
    usuarioActual.nombre + " - Dueño" + (modoDueno === "VIAJES" ? " · Mis viajes" : "");

  if (acciones) {
    acciones.insertAdjacentHTML("afterbegin", `
      <button id="btnModoDueno" class="btn-modo-dueno" onclick="cambiarModoDueno()"
        title="${modoDueno === "VIAJES" ? "Volver a la gestión de pedidos" : "Ver los viajes asignados a vos"}">
        ${modoDueno === "VIAJES" ? "🗂 Gestión" : "🚚 Mis viajes"}
      </button>`);
  }

  document.body.insertAdjacentHTML("beforeend", `
    <button id="fabGasto" class="fab-gasto" onclick="abrirNuevoGasto()" title="Cargar un gasto" aria-label="Cargar un gasto">+</button>`);
}

function cambiarModoDueno() {
  if (!esDueno()) return;
  modoDueno = modoDueno === "VIAJES" ? "GESTION" : "VIAJES";
  try { cerrarPedido(); } catch (e) {}
  if (modoDueno === "VIAJES") vistaTransportistaActual = "HOY";
  pedidosGlobal = [];
  iniciarSistema();
  window.scrollTo({ top: 0 });
}

/* =====================================================================
 *  CARGA DE GASTOS ("+")
 * ===================================================================== */

async function abrirNuevoGasto() {
  if (!esDueno()) return;
  const hoy = new Date();
  const hoyIso = hoy.getFullYear() + "-" + String(hoy.getMonth() + 1).padStart(2, "0") + "-" + String(hoy.getDate()).padStart(2, "0");

  setTimeout(() => {
    const imp = document.getElementById("f_importe");
    if (imp) imp.setAttribute("inputmode", "decimal");

    // Sugiere el concepto según lo que se escribe en el detalle (se puede cambiar a mano).
    const det = document.getElementById("f_detalle");
    const cat = document.getElementById("f_categoria");
    const con = document.getElementById("f_concepto");
    if (!det || !con) return;
    let elegidoAMano = false;
    con.addEventListener("change", () => { elegidoAMano = true; });
    const sugerir = () => {
      if (elegidoAMano) return;
      if (!det.value.trim() && !(cat && /CAPITAL|INVERSI/.test(cat.value))) { con.value = ""; return; }
      const c = conceptoPorPalabras({ detalle: det.value, categoria: cat ? cat.value : "" });
      con.value = c === "Otros" ? "" : c;
    };
    det.addEventListener("input", sugerir);
    if (cat) cat.addEventListener("change", sugerir);
  }, 30);

  const r = await ui.formulario("Nuevo gasto", [
    { nombre: "importe", etiqueta: "Importe en pesos", tipo: "text", placeholder: "Ej.: 25.000", obligatorio: true },
    { nombre: "detalle", etiqueta: "Detalle", tipo: "text", placeholder: "Ej.: urnas, cremación, sueldo…", obligatorio: true },
    { nombre: "concepto", etiqueta: "Concepto", tipo: "select", valor: "", obligatorio: true,
      ayuda: "Se sugiere solo según el detalle; podés cambiarlo.",
      opciones: [{ valor: "", texto: "Elegí un concepto…" }].concat(CONCEPTOS_GASTO_APP.map(c => ({ valor: c, texto: c }))) },
    { nombre: "categoria", etiqueta: "Categoría", tipo: "select", valor: "GASTO DE OPERACIÓN",
      opciones: CATEGORIAS_GASTO_APP.map(c => ({ valor: c, texto: mayuscula(c.toLowerCase()) })) },
    { nombre: "formaPago", etiqueta: "Forma de pago", tipo: "select", valor: FORMAS_PAGO_GASTO_APP[0],
      opciones: FORMAS_PAGO_GASTO_APP.map(c => ({ valor: c, texto: mayuscula(c.toLowerCase()) })) },
    { nombre: "fecha", etiqueta: "Fecha", tipo: "date", valor: hoyIso, obligatorio: true }
  ], { textoOk: "Guardar gasto", intro: "Se agrega a la hoja GASTO con vos como responsable." });

  if (!r) return;

  const importe = numeroMonto(r.importe);
  if (!importe || importe <= 0) { ui.toast("Error: el importe no es válido.", "error"); return; }

  try {
    await llamarApi("registrarGastoDueno", [{
      fecha: r.fecha, importe: importe, detalle: r.detalle, categoria: r.categoria, concepto: r.concepto, formaPago: r.formaPago
    }]);
    ui.toast("Gasto guardado: " + fmtPesos(importe) + " · " + r.detalle);
    finanzasCache = null;
    if (vistaAdministradorActual === "METRICAS" && usuarioActual.tipo !== "TRANSPORTISTA") {
      renderFinanzas(pedidosGlobal);
    }
  } catch (e) {
    if (e.message !== "SESION_VENCIDA") ui.toast("Error: " + e.message, "error");
  }
}

/* =====================================================================
 *  FINANZAS
 * ===================================================================== */

async function obtenerFinanzas() {
  if (finanzasCache && Date.now() - finanzasCache.t < 60000) return finanzasCache.datos;
  const datos = await llamarApi("obtenerFinanzasDueno", []);
  finanzasCache = { t: Date.now(), datos };
  return datos;
}

const claveMes = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
const claveMesIso = iso => String(iso || "").slice(0, 7);
const nombreMes = k => {
  const [a, m] = k.split("-").map(Number);
  return mayuscula(new Date(a, m - 1, 1).toLocaleDateString("es-AR", { month: "short", year: "2-digit" }).replace(".", ""));
};
const pct = (a, b) => (b ? a / b * 100 : null);
const fmtPct = n => (n === null || !isFinite(n) ? "—" : Math.round(n).toLocaleString("es-AR") + "%");
const fmtSigno = n => (n < 0 ? "− " : "") + fmtPesos(Math.abs(n));

function ultimos12Meses(hoy) {
  const lista = [];
  for (let i = 11; i >= 0; i--) lista.push(claveMes(new Date(hoy.getFullYear(), hoy.getMonth() - i, 1)));
  return lista;
}

/**
 * Concepto de un gasto: el elegido en la columna CONCEPTO de GASTO;
 * si está vacío (gastos viejos), se deduce por palabras del detalle.
 */
function conceptoGasto(g) {
  if (g.concepto) return g.concepto;
  return conceptoPorPalabras(g);
}

function conceptoPorPalabras(g) {
  const t = normalizarTexto(g.detalle);
  if (g.categoria === "BIENES DE CAPITAL" || g.categoria === "INVERSIÓN INICIAL") return "Inversión / bienes de capital";
  if (/cremac/.test(t)) return "Cremación";
  if (/comisi|vete|recomendac/.test(t)) return "Comisiones veterinarias";
  if (/transport|traslado|flete|miguel|envio|cadete|viaje/.test(t)) return "Transporte";
  if (/sueldo|armado|armados/.test(t)) return "Sueldos y armado";
  if (/alquiler|local|epec|aguas|servidor|telefono|linea|hosting|internet/.test(t)) return "Alquiler y servicios";
  if (/publicidad|publi\b|google ads|ads\b|diario|aviso|promocion|anuncio|instagram|meta ads|folleto/.test(t)) return "Publicidad y marketing";
  if (/registro de marca|arancel|impuesto|monotributo|afip|arca|iibb|tasa/.test(t)) return "Impuestos y trámites";
  if (/urna|caja|box|bolsa|arbol|foto|impres|papel|sticker|precinto|guante|alcohol|ficus|hortensia|cinta|molde|tierra|tarro|pote|circulo|carton|yeso|cemento|hilo|detergente|linsofort|limpieza|libreria|copias|folio|formulario|plasticola|fibron|compas|viruta|sanitizante|palita|lisonfort|bandeja|desodorante|toallita|tijera|tinta|voligoma/.test(t)) return "Insumos y homenajes";
  return "Otros";
}

function calcularFinanzas(pedidos, fin) {
  const hoy = new Date();
  const meses = ultimos12Meses(hoy);
  const base = () => Object.fromEntries(meses.map(k => [k, 0]));

  // Pedidos (ventas) por mes de carga, sin cancelados
  const pedCant = base(), pedImp = base();
  pedidos.forEach(p => {
    if (estadoDe(p) === "CANCELADO") return;
    const d = convertirFechaPedido(p.FECHA_CARGA);
    if (!d) return;
    const k = claveMes(d);
    if (!(k in pedCant)) return;
    pedCant[k]++;
    pedImp[k] += numeroMonto(p.MONTO);
  });

  // Ingresos cobrados (hoja INGRESOS) y gastos (hoja GASTO)
  const ingBruto = base(), ingNeto = base(), gas = base(), gasInv = base();
  fin.ingresos.forEach(i => {
    const k = claveMesIso(i.fecha);
    if (!(k in ingBruto)) return;
    ingBruto[k] += i.monto;
    ingNeto[k] += i.neto;
  });
  fin.gastos.forEach(g => {
    const k = claveMesIso(g.fecha);
    if (!(k in gas)) return;
    gas[k] += g.importe;
    if (conceptoGasto(g) === "Inversión / bienes de capital") gasInv[k] += g.importe;
  });

  const filas = meses.map((k, i) => {
    const resultado = ingNeto[k] - gas[k];
    return {
      k, pedidos: pedCant[k], importe: pedImp[k],
      ticket: pedCant[k] ? pedImp[k] / pedCant[k] : 0,
      varImporte: i > 0 && pedImp[meses[i - 1]] ? (pedImp[k] - pedImp[meses[i - 1]]) / pedImp[meses[i - 1]] * 100 : null,
      bruto: ingBruto[k], neto: ingNeto[k], comisionMp: ingBruto[k] - ingNeto[k],
      gastos: gas[k], inversion: gasInv[k], resultado,
      margen: pct(resultado, ingNeto[k])
    };
  });
  // Se ocultan los meses vacíos anteriores al primer movimiento (quedan al menos 2).
  while (filas.length > 2 && !filas[0].pedidos && !filas[0].bruto && !filas[0].gastos) filas.shift();

  let acum = 0;
  filas.forEach(f => { acum += f.resultado; f.acumulado = acum; });

  return { hoy, meses, filas };
}

/* ---------------- Presentación ---------------- */

function tablaPedidos12(filas) {
  const tot = filas.reduce((s, f) => ({ n: s.n + f.pedidos, imp: s.imp + f.importe }), { n: 0, imp: 0 });
  return `<div class="m-card m-card-ancha">
    <div class="m-card-titulo">Pedidos de los últimos 12 meses <small>sin cancelados · por fecha de carga</small></div>
    <div class="m-tabla-scroll">
      <table class="m-tabla">
        <thead><tr><th>Mes</th><th>Pedidos</th><th>Importe</th><th>Ticket promedio</th><th>Importe vs mes anterior</th></tr></thead>
        <tbody>
          ${filas.slice().reverse().map(f => `<tr>
            <td>${nombreMes(f.k)}</td>
            <td>${fmtNum(f.pedidos)}</td>
            <td>${fmtPesos(f.importe)}</td>
            <td>${f.pedidos ? fmtPesos(f.ticket) : "—"}</td>
            <td>${f.varImporte === null ? "—" : `<span class="var ${f.varImporte >= 0 ? "sube" : "baja"}">${f.varImporte >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(f.varImporte))}%</span>`}</td>
          </tr>`).join("")}
        </tbody>
        <tfoot><tr><td>Total</td><td>${fmtNum(tot.n)}</td><td>${fmtPesos(tot.imp)}</td><td>${tot.n ? fmtPesos(tot.imp / tot.n) : "—"}</td><td></td></tr></tfoot>
      </table>
    </div>
  </div>`;
}

function tablaResultado12(filas) {
  const s = k => filas.reduce((a, f) => a + f[k], 0);
  const totNeto = s("neto"), totGas = s("gastos"), totRes = s("resultado");
  return `<div class="m-card m-card-ancha">
    <div class="m-card-titulo">Ingresos vs gastos · resultado mensual <small>ingresos = hoja INGRESOS (cobrado) · gastos = hoja GASTO</small></div>
    <div class="m-tabla-scroll">
      <table class="m-tabla">
        <thead><tr><th>Mes</th><th>Cobrado</th><th>Comisión MP</th><th>Ingreso neto</th><th>Gastos</th><th>Resultado</th><th>Margen</th><th>Acumulado</th></tr></thead>
        <tbody>
          ${filas.slice().reverse().map(f => `<tr>
            <td>${nombreMes(f.k)}</td>
            <td>${fmtPesos(f.bruto)}</td>
            <td>${f.comisionMp ? "− " + fmtPesos(f.comisionMp) : "—"}</td>
            <td>${fmtPesos(f.neto)}</td>
            <td>${fmtPesos(f.gastos)}${f.inversion ? `<div class="m-sub">incl. inversión ${fmtPesos(f.inversion)}</div>` : ""}</td>
            <td><strong class="${f.resultado < 0 ? "neg" : "pos"}">${fmtSigno(f.resultado)}</strong></td>
            <td>${fmtPct(f.margen)}</td>
            <td class="${f.acumulado < 0 ? "neg" : ""}">${fmtSigno(f.acumulado)}</td>
          </tr>`).join("")}
        </tbody>
        <tfoot><tr><td>Total</td><td>${fmtPesos(s("bruto"))}</td><td>${s("comisionMp") ? "− " + fmtPesos(s("comisionMp")) : "—"}</td><td>${fmtPesos(totNeto)}</td><td>${fmtPesos(totGas)}</td><td><strong class="${totRes < 0 ? "neg" : "pos"}">${fmtSigno(totRes)}</strong></td><td>${fmtPct(pct(totRes, totNeto))}</td><td></td></tr></tfoot>
      </table>
    </div>
  </div>`;
}

/** Barras de resultado mensual (positivo hacia arriba, negativo hacia abajo). */
function graficoResultado(filas) {
  const max = Math.max(1, ...filas.map(f => Math.abs(f.resultado)));
  const hayNeg = filas.some(f => f.resultado < 0);
  return `<div class="m-card m-card-ancha">
    <div class="m-card-titulo">Resultado mensual <small>ingreso neto − gastos</small></div>
    <div class="g-res ${hayNeg ? "con-neg" : ""}" style="grid-template-columns:repeat(${filas.length},1fr)" role="img" aria-label="Resultado mensual de los últimos 12 meses">
      ${filas.map(f => {
        const h = Math.abs(f.resultado) / max * 100;
        const tip = `${nombreMes(f.k)}: ${fmtSigno(f.resultado)} (ingresos ${fmtPesos(f.neto)} · gastos ${fmtPesos(f.gastos)})`;
        return `<div class="g-col" title="${ui.esc(tip)}" tabindex="0">
          <div class="g-pos">${f.resultado > 0 ? `<div class="g-bar pos" style="height:${Math.max(2, h)}%"></div>` : ""}</div>
          ${hayNeg ? `<div class="g-neg">${f.resultado < 0 ? `<div class="g-bar neg" style="height:${Math.max(2, h)}%"></div>` : ""}</div>` : ""}
          <div class="g-lbl">${nombreMes(f.k)}</div>
        </div>`;
      }).join("")}
    </div>
    <div class="m-pie">Pasá el mouse (o tocá) una barra para ver el detalle. Hacia abajo = mes con pérdida.</div>
  </div>`;
}

function filtrarPeriodo(lista, campoFecha, periodo, hoy) {
  const mesAct = claveMes(hoy);
  const mesAnt = claveMes(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1));
  const desde12 = ultimos12Meses(hoy)[0];
  return lista.filter(x => {
    const k = claveMesIso(x[campoFecha]);
    if (periodo === "MES") return k === mesAct;
    if (periodo === "MES_ANT") return k === mesAnt;
    return k >= desde12 && k <= mesAct;
  });
}

function seccionGestion(pedidos, fin, calc) {
  const hoy = calc.hoy;
  const per = periodoCostos;
  const gastos = filtrarPeriodo(fin.gastos, "fecha", per, hoy);
  const ingresos = filtrarPeriodo(fin.ingresos, "fecha", per, hoy);
  const totIng = ingresos.reduce((s, i) => s + i.neto, 0);

  // Pedidos del período (para costo por mascota)
  const pedPer = pedidos.filter(p => {
    if (estadoDe(p) === "CANCELADO") return false;
    const d = convertirFechaPedido(p.FECHA_CARGA);
    return d && filtrarPeriodo([{ f: claveMes(d) + "-01" }], "f", per, hoy).length;
  });

  const porConcepto = new Map();
  gastos.forEach(g => { const c = conceptoGasto(g); porConcepto.set(c, (porConcepto.get(c) || 0) + g.importe); });
  const conceptos = [...porConcepto.entries()].sort((a, b) => b[1] - a[1]);
  const totGas = gastos.reduce((s, g) => s + g.importe, 0);

  const porCategoria = new Map();
  gastos.forEach(g => porCategoria.set(g.categoria, (porCategoria.get(g.categoria) || 0) + g.importe));

  const porCobrador = new Map();
  ingresos.forEach(i => { const c = i.cobrador || "Sin dato"; porCobrador.set(c, (porCobrador.get(c) || 0) + i.monto); });

  const porPlan = new Map();
  ingresos.forEach(i => { const c = i.plan || "Sin plan"; porPlan.set(c, (porPlan.get(c) || 0) + i.monto); });

  const variable = ["Cremación", "Transporte", "Comisiones veterinarias"].reduce((s, c) => s + (porConcepto.get(c) || 0), 0);
  const nPed = pedPer.length;

  const barrasPesos = (titulo, mapa, total, pie) => {
    const pares = [...mapa.entries()].sort((a, b) => b[1] - a[1]);
    const max = Math.max(1, ...pares.map(([, n]) => n));
    return `<div class="m-card">
      <div class="m-card-titulo">${titulo}</div>
      ${!pares.length ? `<p class="vacio">Sin datos en este período.</p>` : pares.map(([nombre, n]) => `
        <div class="m-barra" title="${ui.esc(nombre)}: ${fmtPesos(n)}">
          <div class="m-barra-cab"><span>${ui.esc(mayuscula(String(nombre).toLowerCase()))}</span><strong>${fmtPesos(n)} <small>${fmtPct(pct(n, total))}</small></strong></div>
          <div class="m-barra-pista"><div class="m-barra-valor" style="width:${Math.max(2, n / max * 100)}%"></div></div>
        </div>`).join("")}
      ${pie ? `<div class="m-pie">${ui.esc(pie)}</div>` : ""}
    </div>`;
  };

  const b = (id, t) => `<button class="${per === id ? "activo" : ""}" onclick="cambiarPeriodoCostos('${id}')">${t}</button>`;

  return `<div class="m-card m-card-ancha m-gestion">
    <div class="m-gestion-cab">
      <div class="m-card-titulo">Estructura de costos y cobros</div>
      <div class="menu-pestanas menu-chico">${b("MES", "Este mes")}${b("MES_ANT", "Mes anterior")}${b("12M", "Últimos 12 meses")}</div>
    </div>
    <div class="m-tiles">
      ${tile("Costo por mascota", nPed ? fmtPesos(variable / nPed) : "—", "cremación + transporte + comisiones ÷ pedidos", "Costo variable promedio por pedido del período")}
      ${tile("Costos variables / ingresos", fmtPct(pct(variable, totIng)), "qué parte de lo cobrado se va en costos directos")}
      ${tile("Gastos del período", fmtPesos(totGas), gastos.length + " movimientos")}
      ${tile("Pedidos del período", fmtNum(nPed))}
    </div>
    <div class="m-grid">
      ${barrasPesos("Gastos por concepto", porConcepto, totGas, "Columna CONCEPTO; en los gastos viejos sin concepto, se deduce del detalle")}
      ${barrasPesos("Gastos por categoría", porCategoria, totGas)}
      ${barrasPesos("Cobrado por cada socio", porCobrador, ingresos.reduce((s, i) => s + i.monto, 0), "Según la columna COBRADOR de INGRESOS")}
      ${barrasPesos("Cobrado por plan", porPlan, ingresos.reduce((s, i) => s + i.monto, 0))}
    </div>
  </div>`;
}

function cambiarPeriodoCostos(p) {
  periodoCostos = p;
  renderFinanzas(pedidosGlobal);
}

function ultimosGastos(fin) {
  const lista = fin.gastos.slice().sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 8);
  return `<div class="m-card">
    <div class="m-card-titulo">Últimos gastos cargados</div>
    ${!lista.length ? `<p class="vacio">Todavía no hay gastos.</p>` : `<div class="m-tabla-scroll"><table class="m-tabla">
      <thead><tr><th>Fecha</th><th>Detalle</th><th>Importe</th></tr></thead>
      <tbody>${lista.map(g => `<tr>
        <td>${g.fecha.split("-").reverse().slice(0, 2).join("/")}</td>
        <td class="izq">${ui.esc(g.detalle)}<div class="m-sub">${ui.esc(g.responsable)} · ${ui.esc(mayuscula(g.categoria.toLowerCase()))}</div></td>
        <td>${fmtPesos(g.importe)}</td>
      </tr>`).join("")}</tbody></table></div>`}
    <button class="btn-gasto-inline" onclick="abrirNuevoGasto()">+ Cargar gasto</button>
  </div>`;
}

function tarjetaEquilibrio(pedidos, fin, calc) {
  // Últimos 3 meses completos
  const hoy = calc.hoy;
  const meses3 = [1, 2, 3].map(i => claveMes(new Date(hoy.getFullYear(), hoy.getMonth() - i, 1)));
  const en3 = x => meses3.includes(claveMesIso(x.fecha));
  const gastos = fin.gastos.filter(en3).filter(g => conceptoGasto(g) !== "Inversión / bienes de capital");
  const variables = gastos.filter(g => ["Cremación", "Transporte", "Comisiones veterinarias"].includes(conceptoGasto(g))).reduce((s, g) => s + g.importe, 0);
  const fijos = gastos.reduce((s, g) => s + g.importe, 0) - variables;
  const ing = fin.ingresos.filter(en3);
  const neto = ing.reduce((s, i) => s + i.neto, 0);
  const n = pedidos.filter(p => {
    if (estadoDe(p) === "CANCELADO") return false;
    const d = convertirFechaPedido(p.FECHA_CARGA);
    return d && meses3.includes(claveMes(d));
  }).length;

  const ticketNeto = n ? neto / n : 0;
  const varPorPedido = n ? variables / n : 0;
  const contribucion = ticketNeto - varPorPedido;
  const fijosMes = fijos / 3;
  const equilibrio = contribucion > 0 ? Math.ceil(fijosMes / contribucion) : null;

  // Proyección del mes en curso
  const mesAct = calc.filas[calc.filas.length - 1];
  const diasMes = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate();
  const proy = hoy.getDate() ? mesAct.pedidos / hoy.getDate() * diasMes : 0;

  return `<div class="m-card">
    <div class="m-card-titulo">Punto de equilibrio <small>promedio de los últimos 3 meses</small></div>
    <div class="m-tiempos">
      <div><span>Ticket neto por pedido</span><strong>${n ? fmtPesos(ticketNeto) : "—"}</strong></div>
      <div><span>Costo variable por pedido</span><strong>${n ? fmtPesos(varPorPedido) : "—"}</strong></div>
      <div><span>Te queda por pedido</span><strong>${n ? fmtPesos(contribucion) : "—"}</strong></div>
      <div><span>Gastos fijos por mes</span><strong>${fmtPesos(fijosMes)}</strong></div>
      <div class="total"><span>Pedidos por mes para no perder</span><strong>${equilibrio === null ? "—" : fmtNum(equilibrio)}</strong></div>
      <div><span>Proyección de pedidos de este mes</span><strong>${fmtNum(proy)}${equilibrio ? (proy >= equilibrio ? " ✓" : " ⚠️") : ""}</strong></div>
    </div>
    <div class="m-pie">Variables = cremación, transporte y comisiones; fijos = el resto, sin inversión.</div>
  </div>`;
}

async function renderFinanzas(pedidos) {
  const cont = document.getElementById("m-finanzas");
  if (!cont || !esDueno()) return;

  let fin;
  try {
    fin = await obtenerFinanzas();
  } catch (e) {
    const c = document.getElementById("m-finanzas");
    if (c) c.innerHTML = `<section class="m-seccion"><p class="vacio">No se pudieron cargar las finanzas: ${ui.esc(e.message)}</p></section>`;
    return;
  }

  const actual = document.getElementById("m-finanzas");
  if (!actual) return;

  const calc = calcularFinanzas(pedidos, fin);
  const mes = calc.filas[calc.filas.length - 1];
  const ant = calc.filas[calc.filas.length - 2];
  const anio = String(calc.hoy.getFullYear());
  const resAnio = calc.filas.filter(f => f.k.startsWith(anio)).reduce((s, f) => s + f.resultado, 0);
  const porCobrar = pedidos
    .filter(p => !esFinalizado(p) && String(p.VERIFICACION_PAGO || "").toUpperCase().startsWith("PENDIENTE"))
    .reduce((s, p) => s + numeroMonto(p.MONTO), 0);

  const vsAnt = (a, b) => variacion(a, b) + (b ? `<span class="var-txt">vs ${nombreMes(ant.k)} (${fmtSigno(b)})</span>` : "");

  actual.innerHTML = `<section class="m-seccion m-finanzas">
    <div class="m-seccion-cab">
      <h2>Finanzas</h2>
      <span>${ui.esc(mayuscula(calc.hoy.toLocaleDateString("es-AR", { month: "long", year: "numeric" })))} · solo dueños</span>
    </div>

    <div class="m-tiles">
      ${tile("Facturado del mes", fmtPesos(mes.importe), vsAnt(mes.importe, ant.importe), "Suma de MONTO de los pedidos cargados este mes")}
      ${tile("Cobrado neto del mes", fmtPesos(mes.neto), vsAnt(mes.neto, ant.neto), "Hoja INGRESOS, descontada la comisión de Mercado Pago")}
      ${tile("Gastos del mes", fmtPesos(mes.gastos), vsAnt(mes.gastos, ant.gastos))}
      ${tile("Resultado del mes", `<span class="${mes.resultado < 0 ? "neg" : "pos"}">${fmtSigno(mes.resultado)}</span>`, "margen " + fmtPct(mes.margen))}
      ${tile("Resultado " + anio, `<span class="${resAnio < 0 ? "neg" : "pos"}">${fmtSigno(resAnio)}</span>`, "acumulado del año")}
      ${tile("Por cobrar", fmtPesos(porCobrar), "pedidos activos con pago pendiente")}
    </div>

    <div class="m-grid m-grid-fin">
      ${graficoResultado(calc.filas)}
      ${tablaResultado12(calc.filas)}
      ${tablaPedidos12(calc.filas)}
      ${seccionGestion(pedidos, fin, calc)}
      ${tarjetaEquilibrio(pedidos, fin, calc)}
      ${ultimosGastos(fin)}
    </div>
  </section>`;
}
