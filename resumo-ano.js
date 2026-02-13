const STORAGE_CLIENTES = 'cobrancas';
const STORAGE_CLIENTES_LEGADO = 'cobrancas_2026';
const STORAGE_DESPESAS = 'minhas_despesas';
const STORAGE_SALDO = 'cofrinho_saldo';
const STORAGE_HISTORICO = 'cofrinho_historico';
const STORAGE_POUPANCA = 'poupanca_saldo';
const STORAGE_HIST_POUPANCA = 'poupanca_historico';
const STORAGE_SIDEBAR_RETORNO_FECHADA = 'sidebar_retorno_fechada';
const STORAGE_PULAR_SPLASH_ENTRADA = 'pular_splash_entrada_once';
const DURACAO_TRANSICAO_TEMA = 420;
const SVG_NS = 'http://www.w3.org/2000/svg';

const TAMANHO_GRAFICO = Object.freeze({
    largura: 980,
    altura: 420,
    area: Object.freeze({ esquerda: 78, direita: 940, topo: 30, base: 350 })
});

const CORES_EXEC = Object.freeze({
    receita: '#3aa874',
    despesa: '#c95757',
    media: '#9aa4b2',
    lucro: '#69a6ff',
    negativo: '#f97373',
    eixo: 'rgba(148, 163, 184, 0.22)',
    texto: 'rgba(226, 232, 240, 0.9)'
});

const Common = window.FinCommon;
if (!Common) {
    throw new Error('common.js nao foi carregado antes de resumo-ano.js');
}

const {
    NOMES_MESES: nomesMeses,
    getEl,
    formatarMoeda,
    getDataLocal,
    escapeHtml,
    baixarJson,
    iniciarAnimacaoEntradaPagina,
    STORAGE_PULAR_ENTRADA_PAGINA_ONCE
} = Common;

function migrarStorageClientesLegado() {
    if (localStorage.getItem(STORAGE_CLIENTES) != null) return;
    const dadosLegados = localStorage.getItem(STORAGE_CLIENTES_LEGADO);
    if (dadosLegados != null) localStorage.setItem(STORAGE_CLIENTES, dadosLegados);
}

migrarStorageClientesLegado();

let resumoExecutivoAtual = null;
let graficoResumoAtivo = false;
let modoGraficoAtual = 'receita_despesa';
let mesKpiAtual = 0;
let anoResumoAtual = new Date().getFullYear();
let temaTransicaoTimer = null;

const ordenacaoTabelaResumo = {
    metrica: 'receita',
    ordem: 'desc'
};

function parseJsonStorage(chave, fallback) {
    try {
        const bruto = localStorage.getItem(chave);
        if (bruto == null) return fallback;
        const valor = JSON.parse(bruto);
        return valor ?? fallback;
    } catch (_) {
        return fallback;
    }
}

function clamp(valor, minimo, maximo) {
    return Math.min(maximo, Math.max(minimo, valor));
}

function obterAnoSelecionado() {
    const params = new URLSearchParams(window.location.search);
    const anoParam = Number(params.get('ano'));
    if (Number.isInteger(anoParam) && anoParam >= 2000 && anoParam <= 2100) return anoParam;
    return new Date().getFullYear();
}

function obterDataValida(dataIso) {
    const data = getDataLocal(dataIso);
    if (!data || Number.isNaN(data.getTime())) return null;
    return data;
}

function carregarTema() {
    const temaSalvo = localStorage.getItem('tema_sistema');
    if (temaSalvo === 'light') document.body.classList.add('light-mode');
}

function toggleSidebar() {
    const appWrapper = getEl('app-wrapper');
    if (appWrapper) appWrapper.classList.toggle('sidebar-closed');
}

function aplicarEstadoInicialSidebar() {
    const appWrapper = getEl('app-wrapper');
    if (!appWrapper) return;

    if (localStorage.getItem(STORAGE_SIDEBAR_RETORNO_FECHADA) === '1') {
        appWrapper.classList.add('sidebar-closed');
        localStorage.removeItem(STORAGE_SIDEBAR_RETORNO_FECHADA);
    }
}

function configurarGestosSidebarMobile() {
    const appWrapper = getEl('app-wrapper');
    const sidebar = getEl('sidebar');
    if (!appWrapper || !sidebar) return;

    const LIMIAR_BORDA = 28;
    const LIMIAR_SWIPE = 64;
    const RAZAO_HORIZONTAL = 1.15;

    let inicioX = 0;
    let inicioY = 0;
    let rastreando = false;
    let origemBorda = false;
    let origemSidebar = false;

    const resetarGestos = () => {
        rastreando = false;
        origemBorda = false;
        origemSidebar = false;
    };

    const aoToqueIniciar = event => {
        if (window.innerWidth > 768) return;
        const toque = event.touches?.[0];
        if (!toque) return;

        inicioX = toque.clientX;
        inicioY = toque.clientY;
        rastreando = true;

        const sidebarFechada = appWrapper.classList.contains('sidebar-closed');
        origemBorda = sidebarFechada && inicioX <= LIMIAR_BORDA;

        const alvo = event.target;
        const limiteSidebar = sidebar.getBoundingClientRect().right + 8;
        origemSidebar = !sidebarFechada && (sidebar.contains(alvo) || inicioX <= limiteSidebar);
    };

    const aoToqueFinalizar = event => {
        if (!rastreando || window.innerWidth > 768) {
            resetarGestos();
            return;
        }

        const toque = event.changedTouches?.[0];
        if (!toque) {
            resetarGestos();
            return;
        }

        const deltaX = toque.clientX - inicioX;
        const deltaY = toque.clientY - inicioY;

        if (Math.abs(deltaX) > Math.abs(deltaY) * RAZAO_HORIZONTAL) {
            if (origemBorda && deltaX >= LIMIAR_SWIPE && appWrapper.classList.contains('sidebar-closed')) {
                appWrapper.classList.remove('sidebar-closed');
            } else if (origemSidebar && deltaX <= -LIMIAR_SWIPE && !appWrapper.classList.contains('sidebar-closed')) {
                appWrapper.classList.add('sidebar-closed');
            }
        }

        resetarGestos();
    };

    document.addEventListener('touchstart', aoToqueIniciar, { passive: true });
    document.addEventListener('touchend', aoToqueFinalizar, { passive: true });
    document.addEventListener('touchcancel', resetarGestos, { passive: true });
}

function alternarTema() {
    const botaoTema = getEl('btn-tema');
    if (botaoTema) {
        const rect = botaoTema.getBoundingClientRect();
        document.body.style.setProperty('--theme-origin-x', `${Math.round(rect.left + rect.width / 2)}px`);
        document.body.style.setProperty('--theme-origin-y', `${Math.round(rect.top + rect.height / 2)}px`);
    } else {
        document.body.style.setProperty('--theme-origin-x', '50vw');
        document.body.style.setProperty('--theme-origin-y', '50vh');
    }

    document.body.classList.add('theme-switching');
    void document.body.offsetWidth;
    document.body.classList.toggle('light-mode');
    localStorage.setItem('tema_sistema', document.body.classList.contains('light-mode') ? 'light' : 'dark');

    clearTimeout(temaTransicaoTimer);
    temaTransicaoTimer = setTimeout(() => {
        document.body.classList.remove('theme-switching');
    }, DURACAO_TRANSICAO_TEMA + 40);
}

function exportarDados() {
    baixarJson(
        {
            clientes: localStorage.getItem(STORAGE_CLIENTES),
            saldo: localStorage.getItem(STORAGE_SALDO),
            hist: localStorage.getItem(STORAGE_HISTORICO),
            saldoP: localStorage.getItem(STORAGE_POUPANCA),
            histP: localStorage.getItem(STORAGE_HIST_POUPANCA),
            despesas: localStorage.getItem(STORAGE_DESPESAS)
        },
        `backup_financas_${new Date().toISOString().split('T')[0]}.json`
    );
}

function importarDados(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = e => {
        try {
            const dados = JSON.parse(e.target.result);
            if (dados.clientes != null) localStorage.setItem(STORAGE_CLIENTES, dados.clientes);
            if (dados.saldo != null) localStorage.setItem(STORAGE_SALDO, dados.saldo);
            if (dados.hist != null) localStorage.setItem(STORAGE_HISTORICO, dados.hist);
            if (dados.saldoP != null) localStorage.setItem(STORAGE_POUPANCA, dados.saldoP);
            if (dados.histP != null) localStorage.setItem(STORAGE_HIST_POUPANCA, dados.histP);
            if (dados.despesas != null) localStorage.setItem(STORAGE_DESPESAS, dados.despesas);
            alert('Backup restaurado com sucesso.');
            location.reload();
        } catch (_) {
            alert('Erro ao ler arquivo de backup.');
        }
    };

    reader.readAsText(file);
}

function resetarSistema() {
    if (!confirm('Atencao: isso vai apagar todos os dados. Deseja continuar?')) return;
    if (!confirm('Confirmacao final: essa acao nao pode ser desfeita.')) return;

    const prova = prompt('Digite ZERAR para confirmar:');
    if (prova && prova.toUpperCase() === 'ZERAR') {
        localStorage.clear();
        alert('Sistema zerado com sucesso.');
        window.location.href = 'index.html';
    } else {
        alert('Acao cancelada.');
    }
}

function carregarDadosBrutos() {
    return {
        clientes: parseJsonStorage(STORAGE_CLIENTES, []),
        despesas: parseJsonStorage(STORAGE_DESPESAS, []),
        historicoPoupanca: parseJsonStorage(STORAGE_HIST_POUPANCA, [])
    };
}

function extrairMesAnoHistorico(item, anoPadrao) {
    if (!item) return null;

    const timestamp = Number(item.timestamp);
    if (Number.isFinite(timestamp)) {
        const data = new Date(timestamp);
        const mes = data.getMonth();
        const ano = data.getFullYear();
        if (Number.isInteger(mes) && mes >= 0 && mes <= 11) return { mes, ano };
    }

    const textoData = String(item.data ?? '');
    const match = textoData.match(/(\d{2})\/(\d{2})(?:\/(\d{4}))?/);
    if (!match) return null;

    const mes = Number(match[2]) - 1;
    const ano = match[3] ? Number(match[3]) : anoPadrao;
    if (!Number.isInteger(mes) || mes < 0 || mes > 11) return null;
    if (!Number.isInteger(ano)) return null;

    return { mes, ano };
}

function extrairTimestampHistorico(item, anoPadrao) {
    const timestamp = Number(item?.timestamp);
    if (Number.isFinite(timestamp)) return timestamp;

    const textoData = String(item?.data ?? '');
    const match = textoData.match(/(\d{2})\/(\d{2})(?:\/(\d{4}))?/);
    if (!match) return null;

    const dia = Number(match[1]);
    const mes = Number(match[2]) - 1;
    const ano = match[3] ? Number(match[3]) : anoPadrao;

    const data = new Date(ano, mes, clamp(dia, 1, 31), 12, 0, 0, 0);
    if (Number.isNaN(data.getTime())) return null;
    return data.getTime();
}

function normalizarCategoriaDespesa(item) {
    const base = String(item?.categoria || item?.grupo || item?.tipo || item?.nome || 'Outros').trim();
    if (!base) return 'Outros';

    const texto = base.toLowerCase();
    if (/alug|condom|imovel|energia|agua|luz|internet|telefone/.test(texto)) return 'Infraestrutura';
    if (/folha|salario|prolabore|funcionari|equipe/.test(texto)) return 'Pessoal';
    if (/imposto|tributo|taxa|fiscal|contador/.test(texto)) return 'Impostos';
    if (/marketing|trafego|anuncio|publicidade/.test(texto)) return 'Marketing';
    if (/software|sistema|ferramenta|assinatura|saas/.test(texto)) return 'Tecnologia';
    if (/logistica|frete|transporte|combustivel/.test(texto)) return 'Logistica';

    return base.length > 24 ? `${base.slice(0, 24)}...` : base;
}

function calcularVariacaoPercentual(valorAtual, valorAnterior) {
    if (!Number.isFinite(valorAtual) || !Number.isFinite(valorAnterior)) return null;
    if (Math.abs(valorAnterior) < 0.000001) {
        if (Math.abs(valorAtual) < 0.000001) return 0;
        return null;
    }

    return ((valorAtual - valorAnterior) / Math.abs(valorAnterior)) * 100;
}

function calcularMedia(numeros) {
    const valores = numeros.filter(valor => Number.isFinite(valor));
    if (!valores.length) return 0;
    return valores.reduce((acumulado, valor) => acumulado + valor, 0) / valores.length;
}

function formatarPercentual(valor, comSinal = false) {
    if (!Number.isFinite(valor)) return '--';
    const sinal = comSinal && valor > 0 ? '+' : '';
    return `${sinal}${valor.toFixed(2).replace('.', ',')}%`;
}

function formatarMoedaCompacta(valor) {
    const numero = Number(valor) || 0;
    const absoluto = Math.abs(numero);

    if (absoluto >= 1_000_000) {
        return `R$ ${(numero / 1_000_000).toFixed(1).replace('.', ',')} mi`;
    }

    if (absoluto >= 1_000) {
        return `R$ ${(numero / 1_000).toFixed(1).replace('.', ',')} mil`;
    }

    return formatarMoeda(numero);
}

function obterClasseSinal(valor) {
    if (!Number.isFinite(valor)) return 'exec-value-neutro';
    if (valor > 0) return 'exec-value-positivo';
    if (valor < 0) return 'exec-value-negativo';
    return 'exec-value-neutro';
}

function incrementarMapa(mapa, chave, valor) {
    if (!Number.isFinite(valor) || valor <= 0) return;
    mapa.set(chave, (mapa.get(chave) || 0) + valor);
}

function prepararCategoriasDonut(mapaCategorias) {
    const itensOrdenados = [...mapaCategorias.entries()]
        .map(([nome, valor]) => ({ nome, valor: Number(valor) || 0 }))
        .filter(item => item.valor > 0)
        .sort((a, b) => b.valor - a.valor);

    const total = itensOrdenados.reduce((ac, item) => ac + item.valor, 0);
    if (!total) return [];

    const principais = itensOrdenados.slice(0, 5);
    const restante = itensOrdenados.slice(5).reduce((ac, item) => ac + item.valor, 0);

    const resultado = [...principais];
    if (restante > 0) {
        resultado.push({ nome: 'Outros', valor: restante });
    }

    return resultado.map(item => ({
        ...item,
        percentual: (item.valor / total) * 100
    }));
}
function calcularPicoHistoricoPoupanca(historicoPoupanca, anoPadrao) {
    const eventos = [];

    for (const item of historicoPoupanca) {
        const valor = Number(item?.valor) || 0;
        if (valor <= 0) continue;

        const timestamp = extrairTimestampHistorico(item, anoPadrao);
        if (!Number.isFinite(timestamp)) continue;

        const entrada = item?.tipo === 'depositar' || item?.tipo === 'entrada';
        eventos.push({
            timestamp,
            delta: entrada ? valor : -valor
        });
    }

    eventos.sort((a, b) => a.timestamp - b.timestamp);

    let saldo = 0;
    let pico = { valor: 0, timestamp: null };
    for (const evento of eventos) {
        saldo += evento.delta;
        if (saldo > pico.valor) {
            pico = { valor: saldo, timestamp: evento.timestamp };
        }
    }

    let rotulo = '-';
    if (pico.timestamp != null) {
        const data = new Date(pico.timestamp);
        rotulo = `${nomesMeses[data.getMonth()]} ${data.getFullYear()}`;
    }

    return {
        valor: pico.valor,
        rotulo
    };
}

function calcularProjecaoFinanceira(meses, ano) {
    const hoje = new Date();
    const anoAtual = hoje.getFullYear();
    const mesAtual = hoje.getMonth();

    const ultimoMesComMovimento = meses.reduce((ultimo, item, indice) => {
        const temMovimento = Math.abs(item.receita) > 0.01 || Math.abs(item.despesa) > 0.01 || Math.abs(item.lucro) > 0.01;
        return temMovimento ? indice : ultimo;
    }, -1);

    let ultimoMesReal;
    if (ano < anoAtual) {
        ultimoMesReal = 11;
    } else if (ano > anoAtual) {
        ultimoMesReal = -1;
    } else {
        ultimoMesReal = Math.max(ultimoMesComMovimento, Math.min(mesAtual, 11));
    }

    const serieReal = Array(12).fill(null);
    const serieConservadora = Array(12).fill(null);
    const serieOtimista = Array(12).fill(null);

    if (ultimoMesReal < 0) {
        return {
            ultimoMesReal,
            media3Meses: 0,
            riscoNivel: 'alto',
            riscoLabel: 'Alto',
            fechamentoReal: 0,
            fechamentoConservador: 0,
            fechamentoOtimista: 0,
            serieReal,
            serieConservadora,
            serieOtimista
        };
    }

    let acumuladoReal = 0;
    for (let mes = 0; mes <= ultimoMesReal; mes += 1) {
        acumuladoReal += meses[mes].lucro;
        serieReal[mes] = acumuladoReal;
        serieConservadora[mes] = acumuladoReal;
        serieOtimista[mes] = acumuladoReal;
    }

    const baseMedia = [];
    for (let mes = ultimoMesReal; mes >= 0 && baseMedia.length < 3; mes -= 1) {
        baseMedia.unshift(meses[mes].lucro);
    }

    const media3Meses = calcularMedia(baseMedia);
    let acumuladoConservador = serieConservadora[ultimoMesReal] || 0;
    let acumuladoOtimista = serieOtimista[ultimoMesReal] || 0;

    for (let mes = ultimoMesReal + 1; mes < 12; mes += 1) {
        acumuladoConservador += media3Meses * 0.8;
        acumuladoOtimista += media3Meses * 1.2;
        serieConservadora[mes] = acumuladoConservador;
        serieOtimista[mes] = acumuladoOtimista;
    }

    const fechamentoReal = serieReal[ultimoMesReal] || 0;
    const fechamentoConservador = serieConservadora[11] ?? fechamentoReal;
    const fechamentoOtimista = serieOtimista[11] ?? fechamentoReal;

    let riscoNivel = 'baixo';
    let riscoLabel = 'Baixo';

    if (fechamentoConservador < 0) {
        riscoNivel = 'alto';
        riscoLabel = 'Alto';
    } else if (media3Meses < 0 || fechamentoOtimista < fechamentoReal) {
        riscoNivel = 'medio';
        riscoLabel = 'Medio';
    }

    return {
        ultimoMesReal,
        media3Meses,
        riscoNivel,
        riscoLabel,
        fechamentoReal,
        fechamentoConservador,
        fechamentoOtimista,
        serieReal,
        serieConservadora,
        serieOtimista
    };
}

function agregarDadosExecutivo(ano, dados) {
    const meses = Array.from({ length: 12 }, (_, mes) => ({
        mes,
        receita: 0,
        despesa: 0,
        pendente: 0,
        lucro: 0,
        margem: 0,
        crescimento: null,
        mediaMovel3: 0,
        movPoupanca: 0,
        poupancaAcumulada: 0,
        acumuladoLucro: 0
    }));

    const categoriasAnuais = new Map();

    for (const cliente of dados.clientes) {
        const data = obterDataValida(cliente?.data);
        if (!data || data.getFullYear() !== ano) continue;

        const mes = data.getMonth();
        const valorTotal = Number(cliente?.valor) || 0;
        const valorPago = Number(cliente?.pagoParcial) || 0;
        const recebeu = cliente?.pago ? valorTotal : valorPago;

        meses[mes].receita += Math.max(0, recebeu);

        if (!cliente?.pago) {
            meses[mes].pendente += Math.max(0, valorTotal - valorPago);
        }
    }

    for (const despesa of dados.despesas) {
        const data = obterDataValida(despesa?.data);
        if (!data || data.getFullYear() !== ano) continue;

        const valor = Number(despesa?.valor) || 0;
        if (valor <= 0) continue;
        if (despesa?.status !== 'pago') continue;

        const mes = data.getMonth();
        meses[mes].despesa += valor;

        const categoria = normalizarCategoriaDespesa(despesa);
        incrementarMapa(categoriasAnuais, categoria, valor);
    }

    for (const item of dados.historicoPoupanca) {
        const referencia = extrairMesAnoHistorico(item, ano);
        if (!referencia || referencia.ano !== ano) continue;

        const valor = Number(item?.valor) || 0;
        if (valor <= 0) continue;

        const entrada = item?.tipo === 'depositar' || item?.tipo === 'entrada';
        meses[referencia.mes].movPoupanca += entrada ? valor : -valor;
    }

    let acumuladoPoupanca = 0;
    let acumuladoLucro = 0;

    for (let mes = 0; mes < 12; mes += 1) {
        const atual = meses[mes];
        atual.lucro = atual.receita - atual.despesa;
        atual.margem = atual.receita > 0 ? (atual.lucro / atual.receita) * 100 : 0;

        if (mes > 0) {
            atual.crescimento = calcularVariacaoPercentual(atual.lucro, meses[mes - 1].lucro);
        }

        const janela = [];
        for (let i = Math.max(0, mes - 2); i <= mes; i += 1) janela.push(meses[i].lucro);
        atual.mediaMovel3 = calcularMedia(janela);

        acumuladoPoupanca += atual.movPoupanca;
        atual.poupancaAcumulada = acumuladoPoupanca;

        acumuladoLucro += atual.lucro;
        atual.acumuladoLucro = acumuladoLucro;
    }

    const totalReceita = meses.reduce((ac, item) => ac + item.receita, 0);
    const totalDespesa = meses.reduce((ac, item) => ac + item.despesa, 0);
    const totalLucro = meses.reduce((ac, item) => ac + item.lucro, 0);
    const totalPendente = meses.reduce((ac, item) => ac + item.pendente, 0);
    const totalPoupanca = meses[11].poupancaAcumulada;

    const mesComDados = meses.reduce((ultimo, item, indice) => {
        const temDados = Math.abs(item.receita) > 0.01
            || Math.abs(item.despesa) > 0.01
            || Math.abs(item.movPoupanca) > 0.01
            || Math.abs(item.pendente) > 0.01;
        return temDados ? indice : ultimo;
    }, -1);

    const anoAtual = new Date().getFullYear();
    const mesPadrao = ano === anoAtual
        ? clamp(new Date().getMonth(), 0, 11)
        : (mesComDados >= 0 ? mesComDados : 0);

    const donutCategorias = prepararCategoriasDonut(categoriasAnuais);
    const picoHistoricoPoupanca = calcularPicoHistoricoPoupanca(dados.historicoPoupanca, ano);
    const projecao = calcularProjecaoFinanceira(meses, ano);

    return {
        ano,
        meses,
        totais: {
            receita: totalReceita,
            despesa: totalDespesa,
            lucro: totalLucro,
            pendente: totalPendente,
            poupanca: totalPoupanca
        },
        mesReferenciaPadrao: mesPadrao,
        categoriasDonut: donutCategorias,
        picoHistoricoPoupanca,
        projecao
    };
}

function criarSvgElemento(tag, atributos = {}, texto = '') {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [chave, valor] of Object.entries(atributos)) {
        if (valor == null) continue;
        el.setAttribute(chave, String(valor));
    }
    if (texto) el.textContent = texto;
    return el;
}

function limparGraficoSvg() {
    const svg = getEl('exec-chart-svg');
    if (!svg) return null;
    svg.innerHTML = '';
    return svg;
}

function obterAreaPlot() {
    const esquerda = TAMANHO_GRAFICO.area.esquerda;
    const direita = TAMANHO_GRAFICO.area.direita;
    const topo = TAMANHO_GRAFICO.area.topo;
    const base = TAMANHO_GRAFICO.area.base;

    return {
        esquerda,
        direita,
        topo,
        base,
        largura: direita - esquerda,
        altura: base - topo
    };
}

function mapearX(indice, total, area) {
    const divisor = Math.max(1, total - 1);
    return area.esquerda + (area.largura * (indice / divisor));
}

function criarEscalaY(valores, area, incluirZero = true) {
    const validos = valores.filter(valor => Number.isFinite(valor));
    if (incluirZero) validos.push(0);

    let minimo = validos.length ? Math.min(...validos) : 0;
    let maximo = validos.length ? Math.max(...validos) : 1;

    if (Math.abs(maximo - minimo) < 0.000001) {
        minimo -= 1;
        maximo += 1;
    }

    const amplitude = maximo - minimo;
    minimo -= amplitude * 0.08;
    maximo += amplitude * 0.08;

    if (incluirZero) {
        minimo = Math.min(minimo, 0);
        maximo = Math.max(maximo, 0);
    }

    const toY = valor => {
        const fator = (maximo - valor) / (maximo - minimo);
        return area.topo + (fator * area.altura);
    };

    return { minimo, maximo, toY };
}

function desenharGradePadrao(svg, area, escala, linhas = 6) {
    for (let i = 0; i <= linhas; i += 1) {
        const fator = i / linhas;
        const y = area.topo + (area.altura * fator);
        const valor = escala.maximo - ((escala.maximo - escala.minimo) * fator);

        const linha = criarSvgElemento('line', {
            x1: area.esquerda,
            y1: y.toFixed(2),
            x2: area.direita,
            y2: y.toFixed(2),
            stroke: CORES_EXEC.eixo,
            'stroke-width': 1
        });
        svg.appendChild(linha);

        const texto = criarSvgElemento('text', {
            x: area.esquerda - 10,
            y: (y + 4).toFixed(2),
            'text-anchor': 'end',
            fill: CORES_EXEC.texto,
            'font-size': 11,
            'font-weight': 600
        }, formatarMoedaCompacta(valor));
        svg.appendChild(texto);
    }

    for (let i = 0; i < 12; i += 1) {
        const x = mapearX(i, 12, area);
        const texto = criarSvgElemento('text', {
            x: x.toFixed(2),
            y: area.base + 22,
            'text-anchor': 'middle',
            fill: CORES_EXEC.texto,
            'font-size': 11,
            'font-weight': 600
        }, nomesMeses[i].slice(0, 3));
        svg.appendChild(texto);
    }
}

function construirPathLinha(pontos) {
    let path = '';
    let iniciou = false;

    for (const ponto of pontos) {
        if (!ponto || !Number.isFinite(ponto.y)) {
            iniciou = false;
            continue;
        }

        if (!iniciou) {
            path += `M ${ponto.x.toFixed(2)} ${ponto.y.toFixed(2)} `;
            iniciou = true;
        } else {
            path += `L ${ponto.x.toFixed(2)} ${ponto.y.toFixed(2)} `;
        }
    }

    return path.trim();
}

function desenharLinha(svg, pontos, opcoes) {
    const d = construirPathLinha(pontos);
    if (!d) return;

    const path = criarSvgElemento('path', {
        d,
        fill: 'none',
        stroke: opcoes.cor,
        'stroke-width': opcoes.espessura ?? 2.4,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'stroke-dasharray': opcoes.traco || null,
        opacity: opcoes.opacidade ?? 1
    });

    svg.appendChild(path);
}

function desenharPontos(svg, pontos, opcoes, onHover) {
    for (let indice = 0; indice < pontos.length; indice += 1) {
        const ponto = pontos[indice];
        if (!ponto || !Number.isFinite(ponto.y)) continue;

        const circulo = criarSvgElemento('circle', {
            cx: ponto.x.toFixed(2),
            cy: ponto.y.toFixed(2),
            r: opcoes.raio ?? 3.6,
            fill: opcoes.cor,
            stroke: opcoes.borda || 'rgba(15, 23, 42, 0.95)',
            'stroke-width': 1.2,
            'data-indice': indice,
            style: 'cursor: crosshair;'
        });

        if (typeof onHover === 'function') {
            circulo.addEventListener('mousemove', event => onHover(event, indice));
            circulo.addEventListener('mouseenter', event => onHover(event, indice));
            circulo.addEventListener('mouseleave', ocultarTooltipGrafico);
        }

        svg.appendChild(circulo);
    }
}

function renderizarLegendaChart(itens) {
    const legenda = getEl('exec-chart-legenda');
    if (!legenda) return;

    legenda.innerHTML = itens.map(item => `
        <span class="exec-legenda-item">
            <i style="background:${escapeHtml(item.cor)}"></i>
            ${escapeHtml(item.rotulo)}
        </span>
    `).join('');
}

function definirTituloGrafico(titulo, insights) {
    const tituloEl = getEl('resumo-ano-grafico-titulo');
    const insightsEl = getEl('resumo-ano-insights');

    if (tituloEl) tituloEl.textContent = titulo;
    if (insightsEl) insightsEl.textContent = insights || '-';
}

function mostrarTooltipGrafico(event, conteudoHtml) {
    const tooltip = getEl('exec-chart-tooltip');
    const stage = getEl('exec-chart-stage');
    if (!tooltip || !stage) return;

    tooltip.innerHTML = conteudoHtml;
    tooltip.hidden = false;

    const stageRect = stage.getBoundingClientRect();
    const tooltipRect = tooltip.getBoundingClientRect();

    const x = clamp(event.clientX - stageRect.left + 14, 8, stageRect.width - tooltipRect.width - 8);
    const y = clamp(event.clientY - stageRect.top - tooltipRect.height - 12, 8, stageRect.height - tooltipRect.height - 8);

    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${y}px`;
}

function ocultarTooltipGrafico() {
    const tooltip = getEl('exec-chart-tooltip');
    if (!tooltip) return;
    tooltip.hidden = true;
}

function registrarHitboxesMes(svg, area, callbackTooltip) {
    const passo = area.largura / 12;

    for (let mes = 0; mes < 12; mes += 1) {
        const centroX = mapearX(mes, 12, area);
        const x = mes === 0 ? area.esquerda : centroX - (passo / 2);
        const largura = mes === 11 ? area.direita - x : passo;

        const hitbox = criarSvgElemento('rect', {
            x: x.toFixed(2),
            y: area.topo,
            width: largura.toFixed(2),
            height: area.altura,
            fill: 'transparent',
            style: 'cursor: crosshair;'
        });

        hitbox.addEventListener('mousemove', event => callbackTooltip(event, mes));
        hitbox.addEventListener('mouseenter', event => callbackTooltip(event, mes));
        hitbox.addEventListener('mouseleave', ocultarTooltipGrafico);

        svg.appendChild(hitbox);
    }
}
function renderizarGraficoReceitaDespesa(resumo) {
    const svg = limparGraficoSvg();
    if (!svg) return;

    const area = obterAreaPlot();
    const valores = [];

    for (const item of resumo.meses) {
        valores.push(item.receita, item.despesa, item.mediaMovel3);
    }

    const escala = criarEscalaY(valores, area, true);
    desenharGradePadrao(svg, area, escala, 6);

    for (const item of resumo.meses) {
        if (item.lucro >= 0) continue;
        const xCentro = mapearX(item.mes, 12, area);
        const largura = area.largura / 12;
        const ret = criarSvgElemento('rect', {
            x: (xCentro - (largura / 2)).toFixed(2),
            y: area.topo,
            width: largura.toFixed(2),
            height: area.altura,
            fill: 'rgba(239, 68, 68, 0.10)'
        });
        svg.appendChild(ret);
    }

    const pontosReceita = resumo.meses.map(item => ({ x: mapearX(item.mes, 12, area), y: escala.toY(item.receita) }));
    const pontosDespesa = resumo.meses.map(item => ({ x: mapearX(item.mes, 12, area), y: escala.toY(item.despesa) }));
    const pontosMedia = resumo.meses.map(item => ({ x: mapearX(item.mes, 12, area), y: escala.toY(item.mediaMovel3) }));

    desenharLinha(svg, pontosReceita, { cor: CORES_EXEC.receita, espessura: 2.8 });
    desenharLinha(svg, pontosDespesa, { cor: CORES_EXEC.despesa, espessura: 2.6 });
    desenharLinha(svg, pontosMedia, { cor: CORES_EXEC.media, espessura: 2.2, traco: '8 7', opacidade: 0.95 });

    desenharPontos(svg, pontosReceita, { cor: CORES_EXEC.receita });
    desenharPontos(svg, pontosDespesa, { cor: CORES_EXEC.despesa });

    registrarHitboxesMes(svg, area, (event, mes) => {
        const item = resumo.meses[mes];
        const html = `
            <strong>${escapeHtml(nomesMeses[mes])}</strong><br>
            Receita: ${formatarMoeda(item.receita)}<br>
            Despesa: ${formatarMoeda(item.despesa)}<br>
            Lucro liquido: ${formatarMoeda(item.lucro)}<br>
            Variacao vs mes anterior: ${formatarPercentual(item.crescimento, true)}
        `;
        mostrarTooltipGrafico(event, html);
    });

    const mesesNegativos = resumo.meses.filter(item => item.lucro < 0).length;
    const crescimentoMedio = calcularMedia(resumo.meses.map(item => item.crescimento).filter(valor => Number.isFinite(valor)));
    const mm3Atual = resumo.meses[11]?.mediaMovel3 ?? 0;

    definirTituloGrafico(
        'Evolucao de receita e despesa',
        `MM3 lucro atual: ${formatarMoeda(mm3Atual)} | Crescimento medio mensal: ${formatarPercentual(crescimentoMedio, true)} | Meses negativos: ${mesesNegativos}`
    );

    renderizarLegendaChart([
        { cor: CORES_EXEC.receita, rotulo: 'Receita mensal' },
        { cor: CORES_EXEC.despesa, rotulo: 'Despesa mensal' },
        { cor: CORES_EXEC.media, rotulo: 'Media movel (3 meses - lucro)' },
        { cor: 'rgba(239, 68, 68, 0.25)', rotulo: 'Mes com lucro negativo' }
    ]);
}

function renderizarGraficoLucroArea(resumo) {
    const svg = limparGraficoSvg();
    if (!svg) return;

    const area = obterAreaPlot();
    const valoresLucro = resumo.meses.map(item => item.lucro);
    const escala = criarEscalaY(valoresLucro, area, true);

    desenharGradePadrao(svg, area, escala, 6);

    const yZero = escala.toY(0);
    const linhaZero = criarSvgElemento('line', {
        x1: area.esquerda,
        y1: yZero.toFixed(2),
        x2: area.direita,
        y2: yZero.toFixed(2),
        stroke: 'rgba(241, 245, 249, 0.65)',
        'stroke-width': 1.3,
        'stroke-dasharray': '5 5'
    });
    svg.appendChild(linhaZero);

    for (const item of resumo.meses) {
        if (item.lucro >= 0) continue;
        const xCentro = mapearX(item.mes, 12, area);
        const largura = area.largura / 12;
        svg.appendChild(criarSvgElemento('rect', {
            x: (xCentro - (largura / 2)).toFixed(2),
            y: area.topo,
            width: largura.toFixed(2),
            height: area.altura,
            fill: 'rgba(239, 68, 68, 0.11)'
        }));
    }

    const pontos = resumo.meses.map(item => ({ x: mapearX(item.mes, 12, area), y: escala.toY(item.lucro) }));

    const dLinha = construirPathLinha(pontos);
    if (dLinha) {
        const primeira = pontos[0];
        const ultima = pontos[pontos.length - 1];
        const dArea = `M ${primeira.x.toFixed(2)} ${yZero.toFixed(2)} ${dLinha.slice(1)} L ${ultima.x.toFixed(2)} ${yZero.toFixed(2)} Z`;

        svg.appendChild(criarSvgElemento('path', {
            d: dArea,
            fill: 'rgba(105, 166, 255, 0.24)',
            stroke: 'none'
        }));

        svg.appendChild(criarSvgElemento('path', {
            d: dLinha,
            fill: 'none',
            stroke: CORES_EXEC.lucro,
            'stroke-width': 2.9,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round'
        }));
    }

    desenharPontos(svg, pontos, { cor: CORES_EXEC.lucro, raio: 3.8 }, (event, indice) => {
        const item = resumo.meses[indice];
        const html = `
            <strong>${escapeHtml(nomesMeses[indice])}</strong><br>
            Lucro liquido: ${formatarMoeda(item.lucro)}<br>
            Margem: ${formatarPercentual(item.margem)}<br>
            Crescimento: ${formatarPercentual(item.crescimento, true)}
        `;
        mostrarTooltipGrafico(event, html);
    });

    const piorMes = [...resumo.meses].sort((a, b) => a.lucro - b.lucro)[0];
    const mesesNegativos = resumo.meses.filter(item => item.lucro < 0).length;

    definirTituloGrafico(
        'Lucro liquido mensal (area)',
        `Ponto de equilibrio em R$ 0,00 | Meses negativos: ${mesesNegativos} | Pior mes: ${nomesMeses[piorMes.mes]} (${formatarMoeda(piorMes.lucro)})`
    );

    renderizarLegendaChart([
        { cor: CORES_EXEC.lucro, rotulo: 'Lucro liquido mensal' },
        { cor: 'rgba(239, 68, 68, 0.25)', rotulo: 'Mes negativo' },
        { cor: 'rgba(241, 245, 249, 0.65)', rotulo: 'Ponto de equilibrio' }
    ]);
}

function pontoPolar(cx, cy, raio, angulo) {
    return {
        x: cx + (raio * Math.cos(angulo)),
        y: cy + (raio * Math.sin(angulo))
    };
}

function caminhoDonut(cx, cy, raioExterno, raioInterno, anguloInicio, anguloFim) {
    const p1 = pontoPolar(cx, cy, raioExterno, anguloInicio);
    const p2 = pontoPolar(cx, cy, raioExterno, anguloFim);
    const p3 = pontoPolar(cx, cy, raioInterno, anguloFim);
    const p4 = pontoPolar(cx, cy, raioInterno, anguloInicio);

    const arcoGrande = (anguloFim - anguloInicio) > Math.PI ? 1 : 0;

    return [
        `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
        `A ${raioExterno} ${raioExterno} 0 ${arcoGrande} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
        `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
        `A ${raioInterno} ${raioInterno} 0 ${arcoGrande} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
        'Z'
    ].join(' ');
}

function renderizarGraficoDonutDespesas(resumo) {
    const svg = limparGraficoSvg();
    if (!svg) return;

    const categorias = resumo.categoriasDonut;

    if (!categorias.length) {
        svg.appendChild(criarSvgElemento('text', {
            x: TAMANHO_GRAFICO.largura / 2,
            y: TAMANHO_GRAFICO.altura / 2,
            'text-anchor': 'middle',
            fill: CORES_EXEC.texto,
            'font-size': 16,
            'font-weight': 600
        }, 'Sem despesas pagas no periodo para distribuicao.'));

        definirTituloGrafico('Distribuicao de despesas por categoria', 'Sem dados no ano selecionado.');
        renderizarLegendaChart([]);
        return;
    }

    const paleta = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#64748b'];
    const total = categorias.reduce((ac, item) => ac + item.valor, 0);

    const cx = 300;
    const cy = 210;
    const raioExterno = 126;
    const raioInterno = 72;

    let angulo = -Math.PI / 2;

    categorias.forEach((item, indice) => {
        const fracao = item.valor / total;
        const proximoAngulo = angulo + (Math.PI * 2 * fracao);
        const cor = paleta[indice % paleta.length];

        const path = criarSvgElemento('path', {
            d: caminhoDonut(cx, cy, raioExterno, raioInterno, angulo, proximoAngulo),
            fill: cor,
            stroke: 'rgba(15, 23, 42, 0.76)',
            'stroke-width': 1.1,
            style: 'cursor: crosshair;'
        });

        const html = `
            <strong>${escapeHtml(item.nome)}</strong><br>
            Valor: ${formatarMoeda(item.valor)}<br>
            Percentual: ${formatarPercentual(item.percentual)}
        `;

        path.addEventListener('mousemove', event => mostrarTooltipGrafico(event, html));
        path.addEventListener('mouseenter', event => mostrarTooltipGrafico(event, html));
        path.addEventListener('mouseleave', ocultarTooltipGrafico);

        svg.appendChild(path);
        angulo = proximoAngulo;
    });

    svg.appendChild(criarSvgElemento('text', {
        x: cx,
        y: cy - 6,
        'text-anchor': 'middle',
        fill: 'rgba(241, 245, 249, 0.9)',
        'font-size': 12,
        'font-weight': 700
    }, 'TOTAL DESPESAS'));

    svg.appendChild(criarSvgElemento('text', {
        x: cx,
        y: cy + 18,
        'text-anchor': 'middle',
        fill: 'rgba(241, 245, 249, 0.98)',
        'font-size': 19,
        'font-weight': 800
    }, formatarMoeda(total)));

    const maisRelevante = categorias[0];
    definirTituloGrafico(
        'Distribuicao de despesas por categoria',
        `Maior consumo: ${maisRelevante.nome} (${formatarPercentual(maisRelevante.percentual)}) | Ate 6 categorias com agrupamento automatico em Outros.`
    );

    renderizarLegendaChart(categorias.map((item, indice) => ({
        cor: paleta[indice % paleta.length],
        rotulo: `${item.nome}: ${formatarPercentual(item.percentual)} (${formatarMoeda(item.valor)})`
    })));
}

function obterValoresValidosSeries(...series) {
    const valores = [];
    for (const serie of series) {
        for (const valor of serie) {
            if (Number.isFinite(valor)) valores.push(valor);
        }
    }
    return valores;
}

function renderizarGraficoProjecao(resumo) {
    const svg = limparGraficoSvg();
    if (!svg) return;

    const area = obterAreaPlot();
    const proj = resumo.projecao;

    const valores = obterValoresValidosSeries(proj.serieReal, proj.serieConservadora, proj.serieOtimista);
    const escala = criarEscalaY(valores, area, true);

    desenharGradePadrao(svg, area, escala, 6);

    const ultimoMesReal = proj.ultimoMesReal;
    if (ultimoMesReal >= 0 && ultimoMesReal < 11) {
        const xInicio = mapearX(ultimoMesReal + 1, 12, area) - (area.largura / 24);
        svg.appendChild(criarSvgElemento('rect', {
            x: xInicio.toFixed(2),
            y: area.topo,
            width: (area.direita - xInicio).toFixed(2),
            height: area.altura,
            fill: 'rgba(148, 163, 184, 0.12)'
        }));
    }

    const pontosReal = proj.serieReal.map((valor, indice) => ({
        x: mapearX(indice, 12, area),
        y: Number.isFinite(valor) ? escala.toY(valor) : NaN
    }));

    const pontosCons = proj.serieConservadora.map((valor, indice) => ({
        x: mapearX(indice, 12, area),
        y: Number.isFinite(valor) ? escala.toY(valor) : NaN
    }));

    const pontosOti = proj.serieOtimista.map((valor, indice) => ({
        x: mapearX(indice, 12, area),
        y: Number.isFinite(valor) ? escala.toY(valor) : NaN
    }));

    desenharLinha(svg, pontosReal, { cor: '#60a5fa', espessura: 2.9 });
    desenharLinha(svg, pontosCons, { cor: '#f59e0b', espessura: 2.3, traco: '8 6' });
    desenharLinha(svg, pontosOti, { cor: '#22c55e', espessura: 2.3, traco: '8 6' });

    desenharPontos(svg, pontosReal, { cor: '#60a5fa', raio: 3.5 });

    registrarHitboxesMes(svg, area, (event, mes) => {
        const real = proj.serieReal[mes];
        const cons = proj.serieConservadora[mes];
        const oti = proj.serieOtimista[mes];

        const html = `
            <strong>${escapeHtml(nomesMeses[mes])}</strong><br>
            Real acumulado: ${Number.isFinite(real) ? formatarMoeda(real) : '--'}<br>
            Conservador: ${Number.isFinite(cons) ? formatarMoeda(cons) : '--'}<br>
            Otimista: ${Number.isFinite(oti) ? formatarMoeda(oti) : '--'}
        `;

        mostrarTooltipGrafico(event, html);
    });

    const contextoMesReal = ultimoMesReal >= 0 ? nomesMeses[ultimoMesReal] : 'Sem base';

    definirTituloGrafico(
        'Projecao financeira (linha real + linhas pontilhadas)',
        `Base media 3 meses: ${formatarMoeda(proj.media3Meses)} | Ultimo mes real: ${contextoMesReal} | Risco: ${proj.riscoLabel}`
    );

    renderizarLegendaChart([
        { cor: '#60a5fa', rotulo: 'Real acumulado' },
        { cor: '#f59e0b', rotulo: 'Projecao conservadora' },
        { cor: '#22c55e', rotulo: 'Projecao otimista' },
        { cor: 'rgba(148, 163, 184, 0.3)', rotulo: 'Faixa de previsao' }
    ]);
}

function renderizarGraficoPoupanca(resumo) {
    const svg = limparGraficoSvg();
    if (!svg) return;

    const area = obterAreaPlot();
    const valores = resumo.meses.map(item => item.poupancaAcumulada);
    const escala = criarEscalaY(valores, area, true);

    desenharGradePadrao(svg, area, escala, 6);

    const pontos = resumo.meses.map(item => ({ x: mapearX(item.mes, 12, area), y: escala.toY(item.poupancaAcumulada) }));
    desenharLinha(svg, pontos, { cor: '#7db1ff', espessura: 2.9 });

    const picoAno = [...resumo.meses].sort((a, b) => b.poupancaAcumulada - a.poupancaAcumulada)[0];

    desenharPontos(svg, pontos, { cor: '#7db1ff', raio: 3.8 }, (event, indice) => {
        const item = resumo.meses[indice];
        const html = `
            <strong>${escapeHtml(nomesMeses[indice])}</strong><br>
            Poupanca acumulada: ${formatarMoeda(item.poupancaAcumulada)}<br>
            Movimento no mes: ${formatarMoeda(item.movPoupanca)}
        `;
        mostrarTooltipGrafico(event, html);
    });

    const idxPico = picoAno?.mes ?? 0;
    const pontoPico = pontos[idxPico];
    if (pontoPico) {
        svg.appendChild(criarSvgElemento('circle', {
            cx: pontoPico.x.toFixed(2),
            cy: pontoPico.y.toFixed(2),
            r: 5.4,
            fill: '#f7c948',
            stroke: 'rgba(15, 23, 42, 0.96)',
            'stroke-width': 1.6
        }));
    }

    const crescimentoAcumulado = resumo.meses[11].poupancaAcumulada - resumo.meses[0].poupancaAcumulada;
    const mediaMov = calcularMedia(resumo.meses.map(item => item.movPoupanca));

    definirTituloGrafico(
        'Evolucao da poupanca (acumulada)',
        `Crescimento acumulado no ano: ${formatarMoeda(crescimentoAcumulado)} | Taxa media mensal: ${formatarMoeda(mediaMov)} | Pico historico: ${formatarMoeda(resumo.picoHistoricoPoupanca.valor)} (${resumo.picoHistoricoPoupanca.rotulo})`
    );

    renderizarLegendaChart([
        { cor: '#7db1ff', rotulo: 'Poupanca acumulada' },
        { cor: '#f7c948', rotulo: 'Maior pico no ano' }
    ]);
}

function renderizarGraficoExecutivo() {
    if (!resumoExecutivoAtual) return;
    ocultarTooltipGrafico();

    if (modoGraficoAtual === 'receita_despesa') {
        renderizarGraficoReceitaDespesa(resumoExecutivoAtual);
        return;
    }

    if (modoGraficoAtual === 'lucro_area') {
        renderizarGraficoLucroArea(resumoExecutivoAtual);
        return;
    }

    if (modoGraficoAtual === 'despesas_donut') {
        renderizarGraficoDonutDespesas(resumoExecutivoAtual);
        return;
    }

    if (modoGraficoAtual === 'projecao_financeira') {
        renderizarGraficoProjecao(resumoExecutivoAtual);
        return;
    }

    renderizarGraficoPoupanca(resumoExecutivoAtual);
}
function preencherSeletorKpiMes(resumo) {
    const seletor = getEl('resumo-kpi-mes');
    if (!seletor) return;

    seletor.innerHTML = `
        <option value="ano">Ano</option>
    ` + nomesMeses.map((nome, indice) => `
        <option value="${indice}">${escapeHtml(nome)}</option>
    `).join('');

    if (mesKpiAtual !== 'ano' && !Number.isInteger(mesKpiAtual)) {
        mesKpiAtual = resumo.mesReferenciaPadrao;
    }

    if (mesKpiAtual === 'ano') {
        seletor.value = 'ano';
    } else {
        mesKpiAtual = clamp(Number(mesKpiAtual) || 0, 0, 11);
        seletor.value = String(mesKpiAtual);
    }
}

function atualizarTitulosKpiReferencia(referenciaAno) {
    const tituloReceita = getEl('exec-kpi-titulo-receita');
    const tituloDespesa = getEl('exec-kpi-titulo-despesa');
    const tituloLucro = getEl('exec-kpi-titulo-lucro');
    const tituloMargem = getEl('exec-kpi-titulo-margem');
    const tituloCrescimento = getEl('exec-kpi-titulo-crescimento');

    if (referenciaAno) {
        if (tituloReceita) tituloReceita.textContent = 'Receita do ano';
        if (tituloDespesa) tituloDespesa.textContent = 'Despesa do ano';
        if (tituloLucro) tituloLucro.textContent = 'Lucro liquido anual';
        if (tituloMargem) tituloMargem.textContent = 'Margem anual';
        if (tituloCrescimento) tituloCrescimento.textContent = 'Crescimento medio mensal';
        return;
    }

    if (tituloReceita) tituloReceita.textContent = 'Receita do mes';
    if (tituloDespesa) tituloDespesa.textContent = 'Despesa do mes';
    if (tituloLucro) tituloLucro.textContent = 'Lucro liquido';
    if (tituloMargem) tituloMargem.textContent = 'Margem';
    if (tituloCrescimento) tituloCrescimento.textContent = 'Crescimento vs mes anterior';
}

function aplicarClasseValor(el, valor) {
    if (!el) return;
    el.classList.remove('exec-value-positivo', 'exec-value-negativo', 'exec-value-neutro');
    el.classList.add(obterClasseSinal(valor));
}

function renderizarKpisMes(resumo) {
    const referenciaAno = mesKpiAtual === 'ano';
    const mes = clamp(Number(mesKpiAtual) || 0, 0, 11);
    const itemMes = resumo.meses[mes];
    if (!itemMes && !referenciaAno) return;

    const crescimentoMedioMensal = calcularMedia(
        resumo.meses
            .map(item => item.crescimento)
            .filter(valor => Number.isFinite(valor))
    );

    const receita = referenciaAno ? resumo.totais.receita : itemMes.receita;
    const despesa = referenciaAno ? resumo.totais.despesa : itemMes.despesa;
    const lucro = referenciaAno ? resumo.totais.lucro : itemMes.lucro;
    const margem = referenciaAno
        ? (receita > 0 ? (lucro / receita) * 100 : 0)
        : itemMes.margem;
    const crescimento = referenciaAno ? crescimentoMedioMensal : itemMes.crescimento;

    const receitaEl = getEl('exec-kpi-receita');
    const despesaEl = getEl('exec-kpi-despesa');
    const lucroEl = getEl('exec-kpi-lucro');
    const margemEl = getEl('exec-kpi-margem');
    const crescimentoEl = getEl('exec-kpi-crescimento');
    const cardLucroEl = getEl('exec-kpi-card-lucro');

    if (receitaEl) receitaEl.textContent = formatarMoeda(receita);
    if (despesaEl) despesaEl.textContent = formatarMoeda(despesa);
    if (lucroEl) lucroEl.textContent = formatarMoeda(lucro);
    if (margemEl) margemEl.textContent = formatarPercentual(margem, true);
    if (crescimentoEl) crescimentoEl.textContent = formatarPercentual(crescimento, true);

    aplicarClasseValor(receitaEl, receita);
    aplicarClasseValor(despesaEl, -despesa);
    aplicarClasseValor(lucroEl, lucro);
    aplicarClasseValor(margemEl, margem);
    aplicarClasseValor(crescimentoEl, crescimento);

    if (cardLucroEl) {
        cardLucroEl.classList.toggle('exec-kpi-alerta', lucro < 0);
    }

    atualizarTitulosKpiReferencia(referenciaAno);
}

function atualizarCardsAnuais(resumo) {
    const recebidoEl = getEl('resumo-total-recebido');
    const despesasEl = getEl('resumo-total-despesas');
    const lucroEl = getEl('resumo-total-lucro');
    const poupancaEl = getEl('resumo-total-poupanca');

    if (recebidoEl) recebidoEl.textContent = formatarMoeda(resumo.totais.receita);
    if (despesasEl) despesasEl.textContent = formatarMoeda(resumo.totais.despesa);
    if (lucroEl) lucroEl.textContent = formatarMoeda(resumo.totais.lucro);
    if (poupancaEl) poupancaEl.textContent = formatarMoeda(resumo.totais.poupanca);

    if (lucroEl) {
        lucroEl.style.color = resumo.totais.lucro >= 0 ? 'var(--success)' : 'var(--danger)';
    }
}

function obterValorOrdenacaoTabela(item, metrica) {
    if (metrica === 'mes') return item.mes;
    if (metrica === 'receita') return item.receita;
    if (metrica === 'despesa') return item.despesa;
    if (metrica === 'margem') return item.margem;
    if (metrica === 'crescimento') return Number.isFinite(item.crescimento) ? item.crescimento : -Infinity;
    if (metrica === 'poupanca') return item.poupancaAcumulada;
    return item.lucro;
}

function obterMesesOrdenadosTabela(meses) {
    const itens = [...meses];
    const { metrica, ordem } = ordenacaoTabelaResumo;

    itens.sort((a, b) => {
        const valorA = obterValorOrdenacaoTabela(a, metrica);
        const valorB = obterValorOrdenacaoTabela(b, metrica);

        if (valorA !== valorB) {
            return ordem === 'asc' ? valorA - valorB : valorB - valorA;
        }

        return a.mes - b.mes;
    });

    return itens;
}

function atualizarBotaoOrdenacaoTabelaResumo() {
    const botao = getEl('btn-ordenar-tabela-resumo');
    if (!botao) return;

    if (ordenacaoTabelaResumo.ordem === 'asc') {
        botao.innerHTML = '<i class="fa-solid fa-arrow-up-wide-short"></i><span>Crescente</span>';
    } else {
        botao.innerHTML = '<i class="fa-solid fa-arrow-down-wide-short"></i><span>Decrescente</span>';
    }
}

function renderizarTabelaResumo(resumo) {
    const corpo = getEl('resumo-ano-corpo');
    const tabela = getEl('tabela-resumo-ano');
    if (!corpo) return;

    const ordenados = obterMesesOrdenadosTabela(resumo.meses);
    if (tabela) {
        tabela.dataset.metricaOrdenacao = ordenacaoTabelaResumo.metrica;
        tabela.dataset.ordemOrdenacao = ordenacaoTabelaResumo.ordem;
    }

    const fragment = document.createDocumentFragment();

    for (let indice = 0; indice < ordenados.length; indice += 1) {
        const item = ordenados[indice];
        const tr = document.createElement('tr');
        if (indice === 0) tr.className = 'resumo-tabela-linha-topo';

        const crescimentoTexto = formatarPercentual(item.crescimento, true);
        const classeLucro = item.lucro >= 0 ? 'resumo-liquido-positivo' : 'resumo-liquido-negativo';

        tr.innerHTML = `
            <td><strong>${escapeHtml(nomesMeses[item.mes])}</strong></td>
            <td>${formatarMoeda(item.receita)}</td>
            <td>${formatarMoeda(item.despesa)}</td>
            <td class="${classeLucro}">${formatarMoeda(item.lucro)}</td>
            <td class="${obterClasseSinal(item.margem)}">${formatarPercentual(item.margem, true)}</td>
            <td class="${obterClasseSinal(item.crescimento)}">${crescimentoTexto}</td>
            <td>${formatarMoeda(item.poupancaAcumulada)}</td>
            <td>
                <div class="resumo-acoes-mes">
                    <button class="btn-mini btn-mini-index" onclick="abrirMesNoIndex(${item.mes})">Index</button>
                    <button class="btn-mini btn-mini-alt" onclick="abrirMesEmDespesas(${item.mes})">Despesas</button>
                    <button class="btn-mini btn-mini-eco" onclick="abrirEconomias(${item.mes})">Economias</button>
                </div>
            </td>
        `;

        fragment.appendChild(tr);
    }

    corpo.innerHTML = '';
    corpo.appendChild(fragment);
}

function aplicarVisualizacaoResumo() {
    const tabelaWrap = getEl('resumo-ano-tabela-wrap');
    const graficoWrap = getEl('resumo-ano-grafico-wrap');
    const botao = getEl('btn-alternar-grafico');
    const controlesTabela = document.querySelector('.resumo-ano-tabela-controles');
    if (!tabelaWrap || !graficoWrap || !botao) return;

    const mostrarGrafico = graficoResumoAtivo;
    tabelaWrap.classList.toggle('resumo-ano-painel-oculto', mostrarGrafico);
    graficoWrap.classList.toggle('resumo-ano-painel-oculto', !mostrarGrafico);

    tabelaWrap.setAttribute('aria-hidden', mostrarGrafico ? 'true' : 'false');
    graficoWrap.setAttribute('aria-hidden', mostrarGrafico ? 'false' : 'true');

    if (controlesTabela) controlesTabela.classList.toggle('oculto-grafico', mostrarGrafico);

    if (mostrarGrafico) {
        botao.innerHTML = '<i class="fa-solid fa-table-list"></i><span>Ver tabela</span>';
    } else {
        botao.innerHTML = '<i class="fa-solid fa-chart-column"></i><span>Ver grafico</span>';
    }
}

function alternarGraficoResumo() {
    graficoResumoAtivo = !graficoResumoAtivo;
    aplicarVisualizacaoResumo();
}

function alternarOrdemTabelaResumo() {
    ordenacaoTabelaResumo.ordem = ordenacaoTabelaResumo.ordem === 'asc' ? 'desc' : 'asc';
    atualizarBotaoOrdenacaoTabelaResumo();

    if (resumoExecutivoAtual) {
        renderizarTabelaResumo(resumoExecutivoAtual);
    }
}

function configurarControlesTabelaResumo() {
    const seletorMetrica = getEl('resumo-tabela-metrica');
    if (!seletorMetrica) return;

    seletorMetrica.value = ordenacaoTabelaResumo.metrica;
    seletorMetrica.addEventListener('change', () => {
        ordenacaoTabelaResumo.metrica = seletorMetrica.value;
        if (resumoExecutivoAtual) renderizarTabelaResumo(resumoExecutivoAtual);
    });

    atualizarBotaoOrdenacaoTabelaResumo();
}

function configurarControlesGraficoResumo() {
    const seletorModo = getEl('resumo-grafico-modo');
    const seletorMesKpi = getEl('resumo-kpi-mes');

    if (seletorModo) {
        seletorModo.value = modoGraficoAtual;
        seletorModo.addEventListener('change', () => {
            modoGraficoAtual = seletorModo.value;
            renderizarGraficoExecutivo();
        });
    }

    if (seletorMesKpi) {
        seletorMesKpi.addEventListener('change', () => {
            mesKpiAtual = seletorMesKpi.value === 'ano'
                ? 'ano'
                : clamp(Number(seletorMesKpi.value) || 0, 0, 11);
            if (resumoExecutivoAtual) renderizarKpisMes(resumoExecutivoAtual);
        });
    }
}

function renderizarResumoExecutivo(ano, resumo) {
    const titulo = getEl('titulo-resumo-ano');
    if (titulo) titulo.textContent = `Resumo do extrato ${ano}`;
    const subtitulo = document.querySelector('.subtitulo-resumo-ano');
    if (subtitulo) subtitulo.textContent = `Movimento mensal e saldo acumulado durante o ano de ${ano}.`;

    resumoExecutivoAtual = resumo;
    anoResumoAtual = ano;

    if (mesKpiAtual !== 'ano' && !Number.isInteger(mesKpiAtual)) {
        mesKpiAtual = resumo.mesReferenciaPadrao;
    }

    preencherSeletorKpiMes(resumo);
    atualizarCardsAnuais(resumo);
    renderizarKpisMes(resumo);
    renderizarTabelaResumo(resumo);
    renderizarGraficoExecutivo();
    aplicarVisualizacaoResumo();
}

function obterSnapshotResumoParaPdf() {
    if (!resumoExecutivoAtual) return null;

    return {
        geradoEm: new Date().toISOString(),
        ano: anoResumoAtual,
        filtros: {
            modoGrafico: modoGraficoAtual,
            mesKpi: mesKpiAtual,
            ordenacaoTabela: { ...ordenacaoTabelaResumo }
        },
        dados: resumoExecutivoAtual
    };
}

function normalizarIndiceMes(mes) {
    const numero = Number(mes);
    if (!Number.isInteger(numero) || numero < 0 || numero > 11) return new Date().getMonth();
    return numero;
}

function abrirMesNoIndex(mes) {
    const mesNormalizado = normalizarIndiceMes(mes);
    const chavePularEntrada = STORAGE_PULAR_ENTRADA_PAGINA_ONCE || 'pular_animacao_entrada_pagina_once';
    try {
        localStorage.setItem(chavePularEntrada, '1');
    } catch (_) {
        // Se o storage falhar, apenas segue navegacao normal.
    }
    window.location.href = `index.html?mes=${encodeURIComponent(String(mesNormalizado))}`;
}

function abrirMesEmDespesas(mes) {
    const mesNormalizado = normalizarIndiceMes(mes);
    window.location.href = `despesas.html?mes=${encodeURIComponent(String(mesNormalizado))}`;
}

function abrirEconomias(mes) {
    const mesNormalizado = normalizarIndiceMes(mes);
    window.location.href = `economias.html?mes=${encodeURIComponent(String(mesNormalizado))}`;
}

function irParaInicio() {
    localStorage.setItem(STORAGE_SIDEBAR_RETORNO_FECHADA, '1');
    localStorage.setItem(STORAGE_PULAR_SPLASH_ENTRADA, '1');
    window.location.href = 'index.html';
}

window.obterResumoExecutivoParaPdf = obterSnapshotResumoParaPdf;

document.addEventListener('DOMContentLoaded', () => {
    carregarTema();
    iniciarAnimacaoEntradaPagina();
    aplicarEstadoInicialSidebar();
    configurarGestosSidebarMobile();
    configurarControlesTabelaResumo();
    configurarControlesGraficoResumo();

    const ano = obterAnoSelecionado();
    const dadosBrutos = carregarDadosBrutos();
    const resumo = agregarDadosExecutivo(ano, dadosBrutos);

    mesKpiAtual = resumo.mesReferenciaPadrao;
    renderizarResumoExecutivo(ano, resumo);
});
