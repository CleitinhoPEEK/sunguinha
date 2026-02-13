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

const Common = window.FinCommon;
if (!Common) {
    throw new Error('common.js não foi carregado antes de resumo-economias.js');
}

const {
    NOMES_MESES: nomesMeses,
    getEl,
    formatarMoeda,
    getDataLocal,
    baixarJson,
    iniciarAnimacaoEntradaPagina
} = Common;

function migrarStorageClientesLegado() {
    if (localStorage.getItem(STORAGE_CLIENTES) != null) return;
    const dadosLegados = localStorage.getItem(STORAGE_CLIENTES_LEGADO);
    if (dadosLegados != null) localStorage.setItem(STORAGE_CLIENTES, dadosLegados);
}

migrarStorageClientesLegado();

let temaTransicaoTimer = null;
const PREFIXOS_AUTOMATICOS_CARTEIRA = Object.freeze([
    'Recebido:',
    'Estorno:',
    'Ajuste manual:',
    'Correção manual:',
    'Pagamento de despesa:',
    'Despesa paga:',
    'Despesa cadastrada como paga:',
    'Ajuste de despesa paga:',
    'Estorno de ajuste de despesa:',
    'Estorno de despesa:',
    'Transferência para Poupança',
    'Resgate da Poupança'
]);

function lerArrayStorage(chave) {
    try {
        const dados = JSON.parse(localStorage.getItem(chave));
        return Array.isArray(dados) ? dados : [];
    } catch (_) {
        return [];
    }
}

function lerNumeroStorage(chave, fallback = 0) {
    const valor = Number(localStorage.getItem(chave));
    return Number.isFinite(valor) ? valor : fallback;
}

function normalizarValorBackup(valor) {
    if (valor == null) return null;
    return typeof valor === 'string' ? valor : JSON.stringify(valor);
}

function normalizarTextoComparacao(texto) {
    return String(texto || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

function isMovimentoCarteiraAutomatico(descricao) {
    const texto = normalizarTextoComparacao(descricao);
    if (!texto) return false;

    return PREFIXOS_AUTOMATICOS_CARTEIRA.some(prefixo => texto.startsWith(normalizarTextoComparacao(prefixo)));
}

function getClasseValorResumo(valor) {
    const numero = Number(valor) || 0;
    if (numero > 0) return 'positivo';
    if (numero < 0) return 'negativo';
    return 'neutro';
}

function formatarMoedaComSinal(valor) {
    const numero = Number(valor) || 0;
    const texto = formatarMoeda(Math.abs(numero));
    if (numero > 0) return `+ ${texto}`;
    if (numero < 0) return `- ${texto}`;
    return texto;
}

function obterAnoSelecionado() {
    const params = new URLSearchParams(window.location.search);
    const anoParam = Number(params.get('ano'));
    if (Number.isInteger(anoParam) && anoParam >= 2000 && anoParam <= 2100) return anoParam;
    return new Date().getFullYear();
}

function obterMesAnoDataIso(dataIso) {
    if (!dataIso) return null;

    const data = getDataLocal(dataIso);
    if (Number.isNaN(data.getTime())) return null;

    const mes = data.getMonth();
    const ano = data.getFullYear();
    if (!Number.isInteger(mes) || mes < 0 || mes > 11) return null;
    if (!Number.isInteger(ano)) return null;

    return { mes, ano };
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

function irParaInicio() {
    localStorage.setItem(STORAGE_SIDEBAR_RETORNO_FECHADA, '1');
    localStorage.setItem(STORAGE_PULAR_SPLASH_ENTRADA, '1');
    window.location.href = 'index.html';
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
            const mapaCampos = [
                { origem: 'clientes', destino: STORAGE_CLIENTES },
                { origem: 'saldo', destino: STORAGE_SALDO },
                { origem: 'hist', destino: STORAGE_HISTORICO },
                { origem: 'saldoP', destino: STORAGE_POUPANCA },
                { origem: 'histP', destino: STORAGE_HIST_POUPANCA },
                { origem: 'despesas', destino: STORAGE_DESPESAS }
            ];

            for (const campo of mapaCampos) {
                if (!(campo.origem in dados)) continue;
                const valorNormalizado = normalizarValorBackup(dados[campo.origem]);
                if (valorNormalizado != null) localStorage.setItem(campo.destino, valorNormalizado);
            }

            alert('Backup restaurado com sucesso.');
            location.reload();
        } catch (_) {
            alert('Erro ao ler arquivo de backup.');
        } finally {
            if (event?.target) event.target.value = '';
        }
    };

    reader.readAsText(file);
}

function resetarSistema() {
    if (!confirm('Atenção: isso vai apagar todos os dados. Deseja continuar?')) return;
    if (!confirm('Confirmação final: essa ação não pode ser desfeita.')) return;

    const prova = prompt('Digite ZERAR para confirmar:');
    if (prova && prova.toUpperCase() === 'ZERAR') {
        localStorage.clear();
        alert('Sistema zerado com sucesso.');
        window.location.href = 'index.html';
    } else {
        alert('Ação cancelada.');
    }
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

function calcularResumoEconomiasAnual(anoSelecionado) {
    const historicoCarteira = lerArrayStorage(STORAGE_HISTORICO);
    const historicoPoupanca = lerArrayStorage(STORAGE_HIST_POUPANCA);
    const despesas = lerArrayStorage(STORAGE_DESPESAS);
    const clientes = lerArrayStorage(STORAGE_CLIENTES);

    const carteiraMes = Array.from({ length: 12 }, () => 0);
    const poupancaMes = Array.from({ length: 12 }, () => 0);
    const recebidoMes = Array.from({ length: 12 }, () => 0);
    const despesasMes = Array.from({ length: 12 }, () => 0);

    for (const item of historicoPoupanca) {
        const referencia = extrairMesAnoHistorico(item, anoSelecionado);
        if (!referencia || referencia.ano !== anoSelecionado) continue;

        const valor = Number(item.valor) || 0;
        if (valor <= 0) continue;

        if (item.tipo === 'depositar' || item.tipo === 'entrada') poupancaMes[referencia.mes] += valor;
        else poupancaMes[referencia.mes] -= valor;

        // Movimentação da poupança impacta a carteira no sentido oposto.
        carteiraMes[referencia.mes] += item.tipo === 'depositar' ? -valor : valor;
    }

    for (const cliente of clientes) {
        const referencia = obterMesAnoDataIso(cliente?.data);
        if (!referencia || referencia.ano !== anoSelecionado) continue;

        const valorTotal = Number(cliente?.valor) || 0;
        const valorPagoParcial = Number(cliente?.pagoParcial) || 0;
        const valorRecebido = cliente?.pago
            ? valorTotal
            : Math.max(0, Math.min(valorTotal, valorPagoParcial));

        if (valorRecebido > 0) {
            recebidoMes[referencia.mes] += valorRecebido;
            carteiraMes[referencia.mes] += valorRecebido;
        }
    }

    for (const despesa of despesas) {
        if (!despesa || despesa.status !== 'pago') continue;

        const referencia = obterMesAnoDataIso(despesa.data);
        if (!referencia || referencia.ano !== anoSelecionado) continue;

        const valor = Number(despesa.valor) || 0;
        if (valor <= 0) continue;

        despesasMes[referencia.mes] += valor;
        carteiraMes[referencia.mes] -= valor;
    }

    for (const item of historicoCarteira) {
        const referencia = extrairMesAnoHistorico(item, anoSelecionado);
        if (!referencia || referencia.ano !== anoSelecionado) continue;
        if (isMovimentoCarteiraAutomatico(item.descricao)) continue;

        const valor = Number(item.valor) || 0;
        if (valor <= 0) continue;

        const isEntrada = item.tipo === 'depositar' || item.tipo === 'entrada';
        carteiraMes[referencia.mes] += isEntrada ? valor : -valor;
    }

    const acumuladoPoupancaMes = [];
    let acumulado = 0;

    for (let mes = 0; mes < 12; mes += 1) {
        acumulado += poupancaMes[mes];
        acumuladoPoupancaMes.push(acumulado);
    }

    return { carteiraMes, poupancaMes, acumuladoPoupancaMes, recebidoMes, despesasMes };
}

function renderizarCardsResumo(resumo) {
    const totalRecebido = resumo.recebidoMes.reduce((acc, valor) => acc + valor, 0);
    const totalDespesas = resumo.despesasMes.reduce((acc, valor) => acc + valor, 0);

    const saldoCarteira = lerNumeroStorage(STORAGE_SALDO, lerNumeroStorage('economias', 0));
    const saldoPoupanca = lerNumeroStorage(STORAGE_POUPANCA, 0);

    const totalRecebidoEl = getEl('resumo-eco-total-recebido');
    const totalDespesasEl = getEl('resumo-eco-total-despesas');
    const saldoCarteiraEl = getEl('resumo-eco-saldo-carteira');
    const saldoPoupancaEl = getEl('resumo-eco-saldo-poupanca');

    if (totalRecebidoEl) totalRecebidoEl.textContent = formatarMoeda(totalRecebido);
    if (totalDespesasEl) totalDespesasEl.textContent = formatarMoeda(totalDespesas);
    if (saldoCarteiraEl) saldoCarteiraEl.textContent = formatarMoeda(saldoCarteira);
    if (saldoPoupancaEl) saldoPoupancaEl.textContent = formatarMoeda(saldoPoupanca);
}

function renderizarGraficoResumo(resumo) {
    const graficoEl = getEl('resumo-economias-grafico');
    if (!graficoEl) return;

    const valoresAbsolutos = [
        ...resumo.carteiraMes.map(valor => Math.abs(valor)),
        ...resumo.poupancaMes.map(valor => Math.abs(valor))
    ];
    const temMovimentacao = valoresAbsolutos.some(valor => valor > 0);

    if (!temMovimentacao) {
        graficoEl.innerHTML = '<p class="resumo-economias-grafico-vazio">Sem movimentações no ano selecionado.</p>';
        return;
    }

    const maxValor = Math.max(1, ...valoresAbsolutos);
    const fragment = document.createDocumentFragment();

    for (let mes = 0; mes < 12; mes += 1) {
        const valorCarteira = resumo.carteiraMes[mes];
        const valorPoupanca = resumo.poupancaMes[mes];

        const alturaCarteira = Math.round((Math.abs(valorCarteira) / maxValor) * 100);
        const alturaPoupanca = Math.round((Math.abs(valorPoupanca) / maxValor) * 100);

        const coluna = document.createElement('article');
        coluna.className = 'resumo-eco-coluna';
        coluna.setAttribute('aria-label', `${nomesMeses[mes]}: Disponível ${formatarMoeda(valorCarteira)} | Poupança ${formatarMoeda(valorPoupanca)}`);
        coluna.innerHTML = `
            <div class="resumo-eco-coluna-barras">
                <div class="resumo-eco-bar ${valorCarteira >= 0 ? 'positivo' : 'negativo'}" style="height:${alturaCarteira}%;" title="Disponível: ${formatarMoeda(valorCarteira)}"></div>
                <div class="resumo-eco-bar poupanca ${valorPoupanca >= 0 ? 'positivo' : 'negativo'}" style="height:${alturaPoupanca}%;" title="Poupança: ${formatarMoeda(valorPoupanca)}"></div>
            </div>
            <div class="resumo-eco-coluna-mes">${nomesMeses[mes].slice(0, 3)}</div>
        `;

        fragment.appendChild(coluna);
    }

    graficoEl.innerHTML = '';
    graficoEl.appendChild(fragment);
}

function renderizarTabelaResumo(resumo) {
    const corpo = getEl('resumo-economias-corpo');
    if (!corpo) return;

    const fragment = document.createDocumentFragment();

    for (let mes = 0; mes < 12; mes += 1) {
        const movimentoCarteira = resumo.carteiraMes[mes];
        const movimentoPoupanca = resumo.poupancaMes[mes];
        const saldoAcumuladoPoupanca = resumo.acumuladoPoupancaMes[mes];

        const classeMovCarteira = getClasseValorResumo(movimentoCarteira);
        const classeMovPoupanca = getClasseValorResumo(movimentoPoupanca);
        const classeSaldoAcumulado = getClasseValorResumo(saldoAcumuladoPoupanca);

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${nomesMeses[mes]}</td>
            <td class="resumo-eco-valor ${classeMovCarteira}">${formatarMoedaComSinal(movimentoCarteira)}</td>
            <td class="resumo-eco-valor coluna-poupanca-mov ${classeMovPoupanca}">${formatarMoedaComSinal(movimentoPoupanca)}</td>
            <td class="resumo-eco-valor coluna-poupanca-acumulado ${classeSaldoAcumulado}">${formatarMoeda(saldoAcumuladoPoupanca)}</td>
        `;
        fragment.appendChild(tr);
    }

    corpo.innerHTML = '';
    corpo.appendChild(fragment);
}

function inicializarResumoEconomias() {
    const anoSelecionado = obterAnoSelecionado();
    document.title = `Resumo de economias ${anoSelecionado}`;

    const titulo = getEl('titulo-resumo-economias');
    if (titulo) titulo.textContent = `Resumo de economias ${anoSelecionado}`;

    const subtitulo = document.querySelector('.subtitulo-resumo-economias');
    if (subtitulo) {
        subtitulo.textContent = `Visão anual de ${anoSelecionado}: movimento mensal e saldo acumulado da poupança.`;
    }

    const resumo = calcularResumoEconomiasAnual(anoSelecionado);
    renderizarCardsResumo(resumo);
    renderizarGraficoResumo(resumo);
    renderizarTabelaResumo(resumo);
}

document.addEventListener('DOMContentLoaded', () => {
    carregarTema();
    aplicarEstadoInicialSidebar();
    configurarGestosSidebarMobile();
    iniciarAnimacaoEntradaPagina();
    inicializarResumoEconomias();
});
