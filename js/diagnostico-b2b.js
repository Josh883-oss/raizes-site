/**
 * Raízes Proteção Patrimonial Rural — Diagnóstico Tributário, Societário e Patrimonial (B2B)
 * Reunião consultiva ao vivo: Lucro Real + Frota Operacional + SPE Locadora (MG) + Visão 2026.
 */

(function () {
  'use strict';

  var STORAGE_KEY = 'raizes_diagnostico_b2b_v1';
  var FIPE_API = 'https://parallelum.com.br/fipe/api/v1';
  var fipeCache = { marcas: {}, modelos: {}, anos: {} };
  var SAAS_ENDPOINT = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ? 'http://127.0.0.1:8000/diagnostico-completo'
    : 'https://app.raizes.agr.br/diagnostico-completo';

  var brlFormatter = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  function formatBRL(val) {
    var n = Number(val) || 0;
    return brlFormatter.format(n);
  }

  function parseBRL(val) {
    if (val === null || val === undefined) return 0;
    var s = String(val).replace(/[^\d,.-]/g, '').trim();
    if (!s) return 0;
    if (s.indexOf(',') > -1) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      var parts = s.split('.');
      if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
        s = s.replace(/\./g, '');
      }
    }
    var n = parseFloat(s);
    return isNaN(n) ? 0 : Math.max(0, n);
  }

  function formatMoneyInput(input) {
    var v = parseBRL(input.value);
    if (v > 0) {
      input.value = v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    } else {
      input.value = '';
    }
  }

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function $(id) {
    return document.getElementById(id);
  }

  function formatDateBR(isoDate) {
    if (!isoDate || isoDate.indexOf('-') === -1) return isoDate || '—';
    var p = isoDate.split('-');
    if (p.length !== 3) return isoDate;
    return p[2] + '/' + p[1] + '/' + p[0];
  }

  // ==================== MENU MOBILE & DATA INICIAL ====================

  function initChrome() {
    var toggle = document.querySelector('.menu-toggle');
    var links = $('menu-links');
    if (toggle && links) {
      toggle.addEventListener('click', function () {
        var isOpen = links.classList.toggle('open');
        toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      });
    }
    var anoEl = $('ano');
    if (anoEl) anoEl.textContent = new Date().getFullYear();

    var dataEl = $('b2b-reuniao-data');
    if (dataEl && !dataEl.value) {
      var now = new Date();
      var yyyy = now.getFullYear();
      var mm = String(now.getMonth() + 1).padStart(2, '0');
      var dd = String(now.getDate()).padStart(2, '0');
      dataEl.value = yyyy + '-' + mm + '-' + dd;
    }
  }

  // ==================== NAVEGAÇÃO ENTRE AS 3 PARTES ====================

  function switchB2BStep(step) {
    var s = String(step);
    document.querySelectorAll('[data-b2b-step]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-b2b-step') === s);
    });
    document.querySelectorAll('[data-b2b-panel]').forEach(function (panel) {
      panel.classList.toggle('active', panel.getAttribute('data-b2b-panel') === s);
    });
  }

  // ==================== REPEATER INDIVIDUAL DE VEÍCULOS ====================

  function fipeTipoPorCat(cat) {
    return cat === 'caminhao' ? 'caminhoes' : 'carros';
  }

  function fetchFipeJson(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('FIPE HTTP ' + r.status);
      return r.json();
    });
  }

  function populateFipeSelect(sel, items, placeholder, selectedVal) {
    if (!sel) return;
    var html = '<option value="">' + esc(placeholder) + '</option>';
    (items || []).forEach(function (it) {
      var val = String(it.codigo);
      var selected = (selectedVal && String(selectedVal) === val) ? ' selected' : '';
      html += '<option value="' + esc(val) + '"' + selected + '>' + esc(it.nome) + '</option>';
    });
    sel.innerHTML = html;
    sel.disabled = !(items && items.length > 0);
  }

  function loadFipeMarcas(item) {
    if (!item) return;
    var catEl = item.querySelector('[data-vf="categoria"]');
    var marcaEl = item.querySelector('[data-fipe="marca"]');
    if (!marcaEl) return;
    var tipo = fipeTipoPorCat(catEl ? catEl.value : 'leve');
    item.setAttribute('data-fipe-tipo', tipo);

    if (fipeCache.marcas[tipo]) {
      populateFipeSelect(marcaEl, fipeCache.marcas[tipo], '1. Selecione a Marca...');
      return;
    }
    marcaEl.innerHTML = '<option value="">Carregando marcas FIPE...</option>';
    marcaEl.disabled = true;
    fetchFipeJson(FIPE_API + '/' + tipo + '/marcas')
      .then(function (list) {
        fipeCache.marcas[tipo] = list;
        populateFipeSelect(marcaEl, list, '1. Selecione a Marca...');
      })
      .catch(function () {
        marcaEl.innerHTML = '<option value="">FIPE indisponível (digite manual)</option>';
        marcaEl.disabled = true;
      });
  }

  function handleFipeEvent(ev) {
    var target = ev.target;
    if (!target) return;
    var item = target.closest('.b2b-veiculo-item');
    if (!item) return;

    var catEl = item.querySelector('[data-vf="categoria"]');
    var tipo = fipeTipoPorCat(catEl ? catEl.value : 'leve');
    var marcaEl = item.querySelector('[data-fipe="marca"]');
    var modeloEl = item.querySelector('[data-fipe="modelo"]');
    var anoEl = item.querySelector('[data-fipe="ano"]');
    var tagEl = item.querySelector('.b2b-fipe-tag');

    // Se mudou categoria e mudou tipo FIPE (carros <-> caminhoes), recarrega marcas
    if (target.getAttribute('data-vf') === 'categoria') {
      if (item.getAttribute('data-fipe-tipo') !== tipo) {
        populateFipeSelect(modeloEl, [], '2. Selecione o Modelo...');
        populateFipeSelect(anoEl, [], '3. Selecione o Ano...');
        loadFipeMarcas(item);
      }
      return;
    }

    var role = target.getAttribute('data-fipe');
    if (!role) return;

    if (role === 'marca') {
      var marcaId = marcaEl.value;
      populateFipeSelect(modeloEl, [], '2. Selecione o Modelo...');
      populateFipeSelect(anoEl, [], '3. Selecione o Ano...');
      if (!marcaId) return;

      var keyM = tipo + ':' + marcaId;
      if (fipeCache.modelos[keyM]) {
        populateFipeSelect(modeloEl, fipeCache.modelos[keyM], '2. Selecione o Modelo...');
        return;
      }
      modeloEl.innerHTML = '<option value="">Carregando modelos...</option>';
      modeloEl.disabled = true;
      fetchFipeJson(FIPE_API + '/' + tipo + '/marcas/' + encodeURIComponent(marcaId) + '/modelos')
        .then(function (data) {
          var mods = (data && data.modelos) ? data.modelos : [];
          fipeCache.modelos[keyM] = mods;
          populateFipeSelect(modeloEl, mods, '2. Selecione o Modelo...');
        })
        .catch(function () {
          populateFipeSelect(modeloEl, [], 'Erro ao carregar modelos');
        });
    } else if (role === 'modelo') {
      var mId = marcaEl.value;
      var modId = modeloEl.value;
      populateFipeSelect(anoEl, [], '3. Selecione o Ano...');
      if (!mId || !modId) return;

      var keyA = tipo + ':' + mId + ':' + modId;
      if (fipeCache.anos[keyA]) {
        populateFipeSelect(anoEl, fipeCache.anos[keyA], '3. Selecione o Ano...');
        return;
      }
      anoEl.innerHTML = '<option value="">Carregando anos...</option>';
      anoEl.disabled = true;
      fetchFipeJson(FIPE_API + '/' + tipo + '/marcas/' + encodeURIComponent(mId) + '/modelos/' + encodeURIComponent(modId) + '/anos')
        .then(function (anos) {
          fipeCache.anos[keyA] = anos;
          populateFipeSelect(anoEl, anos, '3. Selecione o Ano...');
        })
        .catch(function () {
          populateFipeSelect(anoEl, [], 'Erro ao carregar anos');
        });
    } else if (role === 'ano') {
      var maId = marcaEl.value;
      var moId = modeloEl.value;
      var anId = anoEl.value;
      if (!maId || !moId || !anId) return;

      if (tagEl) {
        tagEl.textContent = 'Buscando preço FIPE...';
        tagEl.style.display = 'inline-block';
      }
      fetchFipeJson(FIPE_API + '/' + tipo + '/marcas/' + encodeURIComponent(maId) + '/modelos/' + encodeURIComponent(moId) + '/anos/' + encodeURIComponent(anId))
        .then(function (det) {
          if (!det) return;
          var modInput = item.querySelector('[data-vf="modelo"]');
          var anoInput = item.querySelector('[data-vf="ano"]');
          var valInput = item.querySelector('[data-vf="valor"]');
          var codInput = item.querySelector('[data-vf="codigoFipe"]');
          var mesInput = item.querySelector('[data-vf="mesFipe"]');

          if (modInput) modInput.value = ((det.Marca || '') + ' ' + (det.Modelo || '')).trim();
          var anoNum = Number(det.AnoModelo);
          if (anoInput && anoNum) {
            anoInput.value = anoNum >= 32000 ? new Date().getFullYear() : anoNum;
          }
          var preco = parseBRL(det.Valor || '');
          if (valInput && preco > 0) {
            valInput.value = preco.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
          }
          if (codInput) codInput.value = det.CodigoFipe || '';
          if (mesInput) mesInput.value = det.MesReferencia || '';
          if (tagEl && det.CodigoFipe) {
            tagEl.textContent = 'FIPE ' + det.CodigoFipe + (det.MesReferencia ? ' • ' + det.MesReferencia : '');
            tagEl.style.display = 'inline-block';
          }
          updateAll();
        })
        .catch(function () {
          if (tagEl) {
            tagEl.textContent = 'Falha ao consultar FIPE (preencha manual)';
            tagEl.style.display = 'inline-block';
          }
        });
    }
  }

  function tplVeiculo(data, idx) {
    var d = data || {};
    var cat = (d.categoria === 'utilitario' || d.categoria === 'caminhao') ? d.categoria : 'leve';
    var propVal = (['cnpj_principal', 'cnpj_simples', 'pessoa_fisica', 'nova_spe'].indexOf(d.proprietario) >= 0)
      ? d.proprietario
      : 'cnpj_principal';
    var usoOpVal = (d.usoOperacional === false || d.usoOperacional === 'nao') ? 'nao' : 'sim';
    var quitadoVal = (d.quitado === false || d.quitado === 'nao') ? 'nao' : 'sim';
    var fipeTxt = d.codigoFipe ? ('FIPE ' + d.codigoFipe + (d.mesFipe ? ' • ' + d.mesFipe : '')) : '';
    return (
      '<div class="repeater-item b2b-veiculo-item">' +
        '<div class="repeater-item-top">' +
          '<strong>Veículo #' + idx + '</strong>' +
          '<button type="button" class="btn-remove-item" data-remove-veiculo>Remover</button>' +
        '</div>' +
        '<div class="b2b-fipe-bar">' +
          '<div class="b2b-fipe-head">' +
            '<span>Consulta Tabela FIPE (automática)</span>' +
            '<span class="b2b-fipe-tag" style="display:' + (fipeTxt ? 'inline-block' : 'none') + ';">' + esc(fipeTxt) + '</span>' +
          '</div>' +
          '<div class="b2b-fipe-grid">' +
            '<select data-fipe="marca" aria-label="Marca na Tabela FIPE"><option value="">Carregando marcas...</option></select>' +
            '<select data-fipe="modelo" aria-label="Modelo na Tabela FIPE" disabled><option value="">2. Selecione o Modelo...</option></select>' +
            '<select data-fipe="ano" aria-label="Ano na Tabela FIPE" disabled><option value="">3. Selecione o Ano...</option></select>' +
          '</div>' +
        '</div>' +
        '<input type="hidden" data-vf="codigoFipe" value="' + esc(d.codigoFipe || '') + '">' +
        '<input type="hidden" data-vf="mesFipe" value="' + esc(d.mesFipe || '') + '">' +
        '<div class="b2b-veiculo-grid">' +
          '<div class="b2b-field">' +
            '<label>Categoria / IPVA MG</label>' +
            '<select data-vf="categoria">' +
              '<option value="leve"' + (cat === 'leve' ? ' selected' : '') + '>Automóvel / Picape Cabine Dupla / Van (4%)</option>' +
              '<option value="utilitario"' + (cat === 'utilitario' ? ' selected' : '') + '>Furgão / Picape Cabine Simples (3%)</option>' +
              '<option value="caminhao"' + (cat === 'caminhao' ? ' selected' : '') + '>Caminhão / Cavalo Mecânico (1%)</option>' +
            '</select>' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Modelo / Identificação</label>' +
            '<input type="text" data-vf="modelo" value="' + esc(d.modelo || '') + '" placeholder="Ex.: Toyota Hilux SRX">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Ano</label>' +
            '<input type="number" data-vf="ano" min="1980" max="2030" step="1" value="' + esc(d.ano || '') + '" placeholder="2024">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Valor de Mercado / FIPE (R$)</label>' +
            '<input type="text" data-vf="valor" data-money inputmode="decimal" value="' + esc(d.valorRaw || (d.valor ? Number(d.valor).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '')) + '" placeholder="Ex.: 180.000">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Valor contábil (R$) <small style="font-weight:400;color:var(--tinta-3);">(opcional)</small></label>' +
            '<input type="text" data-vf="valorContabil" data-money inputmode="decimal" value="' + esc(d.valorContabilRaw || (d.valorContabil ? Number(d.valorContabil).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '')) + '" placeholder="Se houver balancete">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Proprietário atual</label>' +
            '<select data-vf="proprietario">' +
              '<option value="cnpj_principal"' + (propVal === 'cnpj_principal' ? ' selected' : '') + '>Empresa principal (Lucro Real)</option>' +
              '<option value="cnpj_simples"' + (propVal === 'cnpj_simples' ? ' selected' : '') + '>Empresa vinculada (Simples Nacional)</option>' +
              '<option value="pessoa_fisica"' + (propVal === 'pessoa_fisica' ? ' selected' : '') + '>Pessoa Física (sócios)</option>' +
              '<option value="nova_spe"' + (propVal === 'nova_spe' ? ' selected' : '') + '>Aquisição direta pela nova SPE</option>' +
            '</select>' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Compra (mês/ano) <small style="font-weight:400;color:var(--tinta-3);">(opc.)</small></label>' +
            '<input type="month" data-vf="dataCompra" value="' + esc(d.dataCompra || '') + '">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Uso em campo (crédito PIS/COFINS)?</label>' +
            '<select data-vf="usoOperacional">' +
              '<option value="sim"' + (usoOpVal === 'sim' ? ' selected' : '') + '>Sim — equipe em campo (gera 9,25%)</option>' +
              '<option value="nao"' + (usoOpVal === 'nao' ? ' selected' : '') + '>Não — diretoria / administrativo</option>' +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div class="b2b-quitacao-row">' +
          '<div class="b2b-field">' +
            '<label>Veículo quitado?</label>' +
            '<select data-vf="quitado">' +
              '<option value="sim"' + (quitadoVal === 'sim' ? ' selected' : '') + '>Sim</option>' +
              '<option value="nao"' + (quitadoVal === 'nao' ? ' selected' : '') + '>Não (alienado)</option>' +
            '</select>' +
          '</div>' +
          '<div class="b2b-quitacao-wrap" style="display:' + (quitadoVal === 'nao' ? 'grid' : 'none') + ';">' +
            '<div class="b2b-field">' +
              '<label>Previsão de quitação (mês/ano)</label>' +
              '<input type="month" data-vf="dataQuitacao" value="' + esc(d.dataQuitacao || '') + '">' +
            '</div>' +
            '<small class="hint">Define o cronograma para baixa da alienação fiduciária e transferência para a SPE.</small>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renumberVeiculos() {
    var list = $('b2b-veiculos-list');
    if (!list) return;
    list.querySelectorAll('.b2b-veiculo-item').forEach(function (item, idx) {
      var title = item.querySelector('.repeater-item-top strong');
      if (title) title.textContent = 'Veículo #' + (idx + 1);
    });
  }

  var dynLabelSeq = 0;
  function bindDynamicLabels(root) {
    if (!root) return;
    root.querySelectorAll('.b2b-field, .field').forEach(function (box) {
      var lbl = box.querySelector('label');
      var ctrl = box.querySelector('input, select, textarea');
      if (lbl && ctrl && !lbl.getAttribute('for')) {
        if (!ctrl.id) ctrl.id = 'b2b-dyn-' + (++dynLabelSeq);
        lbl.setAttribute('for', ctrl.id);
      }
    });
  }

  function addVeiculoRow(data) {
    var list = $('b2b-veiculos-list');
    if (!list) return;
    var idx = list.querySelectorAll('.b2b-veiculo-item').length + 1;
    list.insertAdjacentHTML('beforeend', tplVeiculo(data || {}, idx));
    var items = list.querySelectorAll('.b2b-veiculo-item');
    var last = items[items.length - 1];
    bindDynamicLabels(last);
    loadFipeMarcas(last);
  }

  function setVeiculos(arr) {
    var list = $('b2b-veiculos-list');
    if (!list) return;
    list.innerHTML = '';
    if (Array.isArray(arr) && arr.length > 0) {
      arr.forEach(function (v) { addVeiculoRow(v); });
    } else {
      addVeiculoRow({});
    }
  }

  function getVeiculos() {
    var list = $('b2b-veiculos-list');
    if (!list) return [];
    var out = [];
    list.querySelectorAll('.b2b-veiculo-item').forEach(function (item) {
      var catEl = item.querySelector('[data-vf="categoria"]');
      var modEl = item.querySelector('[data-vf="modelo"]');
      var anoEl = item.querySelector('[data-vf="ano"]');
      var valEl = item.querySelector('[data-vf="valor"]');
      var vcEl = item.querySelector('[data-vf="valorContabil"]');
      var propEl = item.querySelector('[data-vf="proprietario"]');
      var usoOpEl = item.querySelector('[data-vf="usoOperacional"]');
      var dcEl = item.querySelector('[data-vf="dataCompra"]');
      var quitEl = item.querySelector('[data-vf="quitado"]');
      var dqEl = item.querySelector('[data-vf="dataQuitacao"]');
      var codEl = item.querySelector('[data-vf="codigoFipe"]');
      var mesEl = item.querySelector('[data-vf="mesFipe"]');
      var categoria = catEl ? catEl.value : 'leve';
      var modelo = modEl ? modEl.value.trim() : '';
      var anoStr = anoEl ? anoEl.value.trim() : '';
      var ano = anoStr ? parseInt(anoStr, 10) : null;
      var valorRaw = valEl ? valEl.value.trim() : '';
      var valor = parseBRL(valorRaw);
      var valorContabilRaw = vcEl ? vcEl.value.trim() : '';
      var valorContabil = parseBRL(valorContabilRaw);
      var proprietario = propEl ? propEl.value : 'cnpj_principal';
      var usoOperacional = (usoOpEl && usoOpEl.value === 'nao') ? 'nao' : 'sim';
      var dataCompra = dcEl ? dcEl.value.trim() : '';
      var quitado = (quitEl && quitEl.value === 'nao') ? 'nao' : 'sim';
      var dataQuitacao = (quitado === 'nao' && dqEl) ? dqEl.value.trim() : '';
      out.push({
        categoria: categoria,
        modelo: modelo,
        ano: (ano && !isNaN(ano)) ? ano : null,
        valorRaw: valorRaw,
        valor: valor,
        valorContabilRaw: valorContabilRaw,
        valorContabil: valorContabil,
        proprietario: proprietario,
        usoOperacional: usoOperacional,
        dataCompra: dataCompra,
        quitado: quitado,
        dataQuitacao: dataQuitacao,
        codigoFipe: codEl ? codEl.value.trim() : '',
        mesFipe: mesEl ? mesEl.value.trim() : ''
      });
    });
    return out;
  }

  // ==================== REPETIDOR INDIVIDUAL DE IMÓVEIS ====================

  var IMOVEL_TIPO_LABELS = {
    galpao_operacional: 'Galpão / Sede Operacional',
    imovel_comercial: 'Imóvel Comercial / Sala',
    imovel_residencial: 'Imóvel Residencial / Particular',
    terreno_lote: 'Terreno / Lote',
    imovel_rural: 'Imóvel Rural / Fazenda'
  };

  var IMOVEL_PROP_LABELS = {
    cpf_socios: 'CPF dos sócios',
    cnpj_principal: 'CNPJ principal (Lucro Real)',
    cnpj_simples: 'Empresa vinculada (Simples)',
    holding: 'Holding Imobiliária',
    terceiros: 'Alugado de terceiros'
  };

  function tplImovel(data, idx) {
    var d = data || {};
    var tipoVal = IMOVEL_TIPO_LABELS[d.tipo] ? d.tipo : 'galpao_operacional';
    var propVal = IMOVEL_PROP_LABELS[d.proprietario] ? d.proprietario : 'cpf_socios';
    var locOpVal = d.locadoOperacional === 'nao' ? 'nao' : 'sim';
    var quitadoVal = (d.quitado === false || d.quitado === 'nao') ? 'nao' : 'sim';
    var valMercFmt = d.valorMercadoRaw || (d.valorMercado ? Number(d.valorMercado).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '');
    var valContFmt = d.valorContabilRaw || (d.valorContabil ? Number(d.valorContabil).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '');
    var alugFmt = d.aluguelMensalRaw || (d.aluguelMensal ? Number(d.aluguelMensal).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '');
    return (
      '<div class="repeater-item b2b-imovel-item">' +
        '<div class="repeater-item-top">' +
          '<strong>Imóvel #' + idx + '</strong>' +
          '<button type="button" class="btn-remove-item" data-remove-imovel>Remover</button>' +
        '</div>' +
        '<div class="b2b-veiculo-grid">' +
          '<div class="b2b-field">' +
            '<label>Tipo / Finalidade</label>' +
            '<select data-if="tipo">' +
              '<option value="galpao_operacional"' + (tipoVal === 'galpao_operacional' ? ' selected' : '') + '>Galpão / Sede Operacional</option>' +
              '<option value="imovel_comercial"' + (tipoVal === 'imovel_comercial' ? ' selected' : '') + '>Imóvel Comercial / Sala / Loja</option>' +
              '<option value="imovel_residencial"' + (tipoVal === 'imovel_residencial' ? ' selected' : '') + '>Imóvel Residencial / Particular</option>' +
              '<option value="terreno_lote"' + (tipoVal === 'terreno_lote' ? ' selected' : '') + '>Terreno / Lote</option>' +
              '<option value="imovel_rural"' + (tipoVal === 'imovel_rural' ? ' selected' : '') + '>Imóvel Rural / Fazenda</option>' +
            '</select>' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Descrição / Cidade</label>' +
            '<input type="text" data-if="descricao" value="' + esc(d.descricao || '') + '" placeholder="Ex.: Galpão Sede Contagem">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Proprietário atual</label>' +
            '<select data-if="proprietario">' +
              '<option value="cpf_socios"' + (propVal === 'cpf_socios' ? ' selected' : '') + '>CPF dos sócios</option>' +
              '<option value="cnpj_principal"' + (propVal === 'cnpj_principal' ? ' selected' : '') + '>CNPJ principal (Lucro Real)</option>' +
              '<option value="cnpj_simples"' + (propVal === 'cnpj_simples' ? ' selected' : '') + '>Empresa vinculada (Simples)</option>' +
              '<option value="holding"' + (propVal === 'holding' ? ' selected' : '') + '>Holding Imobiliária</option>' +
              '<option value="terceiros"' + (propVal === 'terceiros' ? ' selected' : '') + '>Alugado de terceiros</option>' +
            '</select>' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Valor de Mercado (R$)</label>' +
            '<input type="text" data-if="valorMercado" data-money inputmode="decimal" value="' + esc(valMercFmt) + '" placeholder="Ex.: 3.500.000">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Valor contábil / IRPF (R$) <small style="font-weight:400;color:var(--tinta-3);">(opc.)</small></label>' +
            '<input type="text" data-if="valorContabil" data-money inputmode="decimal" value="' + esc(valContFmt) + '" placeholder="Se houver">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Locação Mensal (R$) <small style="font-weight:400;color:var(--tinta-3);">(~0,7% se vazio)</small></label>' +
            '<input type="text" data-if="aluguelMensal" data-money inputmode="decimal" value="' + esc(alugFmt) + '" placeholder="Automático ~0,7%">' +
          '</div>' +
        '</div>' +
        '<div class="b2b-quitacao-row">' +
          '<div class="b2b-field">' +
            '<label>Locado p/ Lucro Real?</label>' +
            '<select data-if="locadoOperacional">' +
              '<option value="sim"' + (locOpVal === 'sim' ? ' selected' : '') + '>Sim (operação)</option>' +
              '<option value="nao"' + (locOpVal === 'nao' ? ' selected' : '') + '>Não (uso próprio / 3ºs)</option>' +
            '</select>' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Imóvel quitado?</label>' +
            '<select data-if="quitado">' +
              '<option value="sim"' + (quitadoVal === 'sim' ? ' selected' : '') + '>Sim</option>' +
              '<option value="nao"' + (quitadoVal === 'nao' ? ' selected' : '') + '>Não (financiado)</option>' +
            '</select>' +
          '</div>' +
          '<div class="b2b-quitacao-wrap" style="display:' + (quitadoVal === 'nao' ? 'grid' : 'none') + ';">' +
            '<div class="b2b-field">' +
              '<label>Previsão de quitação (mês/ano)</label>' +
              '<input type="month" data-if="dataQuitacao" value="' + esc(d.dataQuitacao || '') + '">' +
            '</div>' +
            '<small class="hint">Sinaliza necessidade de anuência do credor para integralização.</small>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renumberImoveis() {
    var list = $('b2b-imoveis-list');
    if (!list) return;
    list.querySelectorAll('.b2b-imovel-item').forEach(function (item, idx) {
      var title = item.querySelector('.repeater-item-top strong');
      if (title) title.textContent = 'Imóvel #' + (idx + 1);
    });
  }

  function addImovelRow(data) {
    var list = $('b2b-imoveis-list');
    if (!list) return;
    var idx = list.querySelectorAll('.b2b-imovel-item').length + 1;
    list.insertAdjacentHTML('beforeend', tplImovel(data || {}, idx));
    var items = list.querySelectorAll('.b2b-imovel-item');
    bindDynamicLabels(items[items.length - 1]);
  }

  function setImoveis(arr) {
    var list = $('b2b-imoveis-list');
    if (!list) return;
    list.innerHTML = '';
    if (Array.isArray(arr) && arr.length > 0) {
      arr.forEach(function (im) { addImovelRow(im); });
    } else {
      addImovelRow({});
    }
  }

  function getImoveis() {
    var list = $('b2b-imoveis-list');
    if (!list) return [];
    var out = [];
    list.querySelectorAll('.b2b-imovel-item').forEach(function (item) {
      var tipoEl = item.querySelector('[data-if="tipo"]');
      var descEl = item.querySelector('[data-if="descricao"]');
      var propEl = item.querySelector('[data-if="proprietario"]');
      var vmEl = item.querySelector('[data-if="valorMercado"]');
      var vcEl = item.querySelector('[data-if="valorContabil"]');
      var alugEl = item.querySelector('[data-if="aluguelMensal"]');
      var locOpEl = item.querySelector('[data-if="locadoOperacional"]');
      var quitEl = item.querySelector('[data-if="quitado"]');
      var dqEl = item.querySelector('[data-if="dataQuitacao"]');

      var valorMercadoRaw = vmEl ? vmEl.value.trim() : '';
      var valorMercado = parseBRL(valorMercadoRaw);
      var aluguelMensalRaw = alugEl ? alugEl.value.trim() : '';
      var aluguelMensal = parseBRL(aluguelMensalRaw);
      var aluguelEfetivo = aluguelMensal > 0 ? aluguelMensal : Math.round(valorMercado * 0.007);
      var quitado = (quitEl && quitEl.value === 'nao') ? 'nao' : 'sim';

      out.push({
        tipo: tipoEl ? tipoEl.value : 'galpao_operacional',
        descricao: descEl ? descEl.value.trim() : '',
        proprietario: propEl ? propEl.value : 'cpf_socios',
        valorMercadoRaw: valorMercadoRaw,
        valorMercado: valorMercado,
        valorContabilRaw: vcEl ? vcEl.value.trim() : '',
        valorContabil: parseBRL(vcEl ? vcEl.value.trim() : ''),
        aluguelMensalRaw: aluguelMensalRaw,
        aluguelMensal: aluguelMensal,
        aluguelEfetivo: aluguelEfetivo,
        locadoOperacional: locOpEl ? locOpEl.value : 'sim',
        quitado: quitado,
        dataQuitacao: (quitado === 'nao' && dqEl) ? dqEl.value.trim() : ''
      });
    });
    return out;
  }

  // ==================== REPETIDORES DE EMPRESAS E SÓCIOS / CÔNJUGES ====================

  var DEFAULT_EMPRESAS_CW = [
    {
      nome: 'C W SERVICOS DE VULCANIZACAO LTDA',
      cnpj: '11.754.302/0001-71',
      regime: 'lucro_real',
      papel: 'operacional',
      sociosResumo: 'Wanir Maia / Cesar Nonato (% a confirmar)',
      cadastroIndependente: 'compartilhado'
    },
    {
      nome: 'CW 2 LOCACAO E MANUTENCAO LTDA',
      cnpj: '64.437.993/0001-46',
      regime: 'simples',
      papel: 'vinculada',
      sociosResumo: 'Aline Coimbra da Silva Maia (Adm.) / Sonia Aparecida de Almeida',
      cadastroIndependente: 'compartilhado'
    }
  ];

  var DEFAULT_SOCIOS_CW = [
    {
      nome: 'Wanir Maia',
      cpf: '',
      participacao: 'CW 1 (% a confirmar)',
      retiradaMensalRaw: '',
      regimeBens: 'a_confirmar',
      filhos: '',
      conjugeNome: 'Aline Coimbra da Silva Maia (sócia-adm. CW 2)',
      conjugeCpf: ''
    },
    {
      nome: 'Cesar Nonato',
      cpf: '',
      participacao: 'CW 1 (% a confirmar)',
      retiradaMensalRaw: '',
      regimeBens: 'a_confirmar',
      filhos: '',
      conjugeNome: 'Sonia Aparecida de Almeida (sócia CW 2)',
      conjugeCpf: ''
    }
  ];

  var EMPRESA_REGIME_LABELS = {
    lucro_real: 'Lucro Real',
    simples: 'Simples Nacional',
    presumido: 'Lucro Presumido',
    holding: 'Holding / Isento'
  };

  var EMPRESA_PAPEL_LABELS = {
    operacional: 'Operacional Principal',
    vinculada: 'Vinculada / Locadora',
    holding: 'Holding / Patrimonial',
    outra: 'Outra'
  };

  function tplEmpresa(data, idx) {
    var d = data || {};
    var reg = EMPRESA_REGIME_LABELS[d.regime] ? d.regime : 'lucro_real';
    var pap = EMPRESA_PAPEL_LABELS[d.papel] ? d.papel : 'operacional';
    var cad = (['compartilhado', 'parcial', 'independente'].indexOf(d.cadastroIndependente) >= 0)
      ? d.cadastroIndependente
      : 'compartilhado';
    return (
      '<div class="repeater-item b2b-empresa-item">' +
        '<div class="repeater-item-top">' +
          '<strong>Empresa #' + idx + '</strong>' +
          '<button type="button" class="btn-remove-item" data-remove-empresa>Remover</button>' +
        '</div>' +
        '<div class="b2b-veiculo-grid">' +
          '<div class="b2b-field">' +
            '<label>Razão Social / Nome da Empresa</label>' +
            '<input type="text" data-ef="nome" value="' + esc(d.nome || '') + '" placeholder="Ex.: C W Serviços de Vulcanização Ltda">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>CNPJ</label>' +
            '<input type="text" data-ef="cnpj" inputmode="numeric" value="' + esc(d.cnpj || '') + '" placeholder="00.000.000/0001-00">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Regime Tributário</label>' +
            '<select data-ef="regime">' +
              '<option value="lucro_real"' + (reg === 'lucro_real' ? ' selected' : '') + '>Lucro Real</option>' +
              '<option value="simples"' + (reg === 'simples' ? ' selected' : '') + '>Simples Nacional</option>' +
              '<option value="presumido"' + (reg === 'presumido' ? ' selected' : '') + '>Lucro Presumido</option>' +
              '<option value="holding"' + (reg === 'holding' ? ' selected' : '') + '>Holding / Isento</option>' +
            '</select>' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Papel no Grupo</label>' +
            '<select data-ef="papel">' +
              '<option value="operacional"' + (pap === 'operacional' ? ' selected' : '') + '>Operacional Principal</option>' +
              '<option value="vinculada"' + (pap === 'vinculada' ? ' selected' : '') + '>Vinculada / Locadora</option>' +
              '<option value="holding"' + (pap === 'holding' ? ' selected' : '') + '>Holding / Patrimonial</option>' +
              '<option value="outra"' + (pap === 'outra' ? ' selected' : '') + '>Outra</option>' +
            '</select>' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Quadro Societário (%)</label>' +
            '<input type="text" data-ef="sociosResumo" value="' + esc(d.sociosResumo || '') + '" placeholder="Ex.: Sócio A (50%) / Sócio B (50%)">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Canais Cadastrais (E-mail / Tel / Banco)</label>' +
            '<select data-ef="cadastroIndependente">' +
              '<option value="compartilhado"' + (cad === 'compartilhado' ? ' selected' : '') + '>Compartilhados com outra empresa</option>' +
              '<option value="parcial"' + (cad === 'parcial' ? ' selected' : '') + '>Parcialmente compartilhados</option>' +
              '<option value="independente"' + (cad === 'independente' ? ' selected' : '') + '>Independentes (próprios)</option>' +
            '</select>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renumberEmpresas() {
    var list = $('b2b-empresas-list');
    if (!list) return;
    list.querySelectorAll('.b2b-empresa-item').forEach(function (item, idx) {
      var title = item.querySelector('.repeater-item-top strong');
      if (title) title.textContent = 'Empresa #' + (idx + 1);
    });
  }

  function addEmpresaRow(data) {
    var list = $('b2b-empresas-list');
    if (!list) return;
    var idx = list.querySelectorAll('.b2b-empresa-item').length + 1;
    list.insertAdjacentHTML('beforeend', tplEmpresa(data || {}, idx));
    var items = list.querySelectorAll('.b2b-empresa-item');
    bindDynamicLabels(items[items.length - 1]);
  }

  function setEmpresas(arr) {
    var list = $('b2b-empresas-list');
    if (!list) return;
    list.innerHTML = '';
    if (Array.isArray(arr) && arr.length > 0) {
      arr.forEach(function (e) { addEmpresaRow(e); });
    } else {
      addEmpresaRow({});
    }
  }

  function getEmpresas() {
    var list = $('b2b-empresas-list');
    if (!list) return [];
    var out = [];
    list.querySelectorAll('.b2b-empresa-item').forEach(function (item) {
      var nomeEl = item.querySelector('[data-ef="nome"]');
      var cnpjEl = item.querySelector('[data-ef="cnpj"]');
      var regEl = item.querySelector('[data-ef="regime"]');
      var papEl = item.querySelector('[data-ef="papel"]');
      var socEl = item.querySelector('[data-ef="sociosResumo"]');
      var cadEl = item.querySelector('[data-ef="cadastroIndependente"]');
      out.push({
        nome: nomeEl ? nomeEl.value.trim() : '',
        cnpj: cnpjEl ? cnpjEl.value.trim() : '',
        regime: regEl ? regEl.value : 'lucro_real',
        papel: papEl ? papEl.value : 'operacional',
        sociosResumo: socEl ? socEl.value.trim() : '',
        cadastroIndependente: cadEl ? cadEl.value : 'compartilhado'
      });
    });
    return out;
  }

  var SOCIO_REGIME_LABELS = {
    a_confirmar: 'A confirmar na reunião',
    comunhao_parcial: 'Comunhão Parcial de Bens',
    comunhao_universal: 'Comunhão Universal de Bens',
    separacao_total: 'Separação Total de Bens',
    solteiro_divorciado: 'Solteiro / Divorciado / Viúvo'
  };

  function tplSocio(data, idx) {
    var d = data || {};
    var reg = SOCIO_REGIME_LABELS[d.regimeBens] ? d.regimeBens : 'a_confirmar';
    return (
      '<div class="repeater-item b2b-socio-item">' +
        '<div class="repeater-item-top">' +
          '<strong>Sócio #' + idx + '</strong>' +
          '<button type="button" class="btn-remove-item" data-remove-socio>Remover</button>' +
        '</div>' +
        '<div class="b2b-veiculo-grid">' +
          '<div class="b2b-field">' +
            '<label>Nome Completo do Sócio(a)</label>' +
            '<input type="text" data-sf="nome" value="' + esc(d.nome || '') + '" placeholder="Ex.: Wanir Maia">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>CPF <small style="font-weight:400;color:var(--tinta-3);">(opcional)</small></label>' +
            '<input type="text" data-sf="cpf" inputmode="numeric" value="' + esc(d.cpf || '') + '" placeholder="000.000.000-00">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Empresas e % de Cotas</label>' +
            '<input type="text" data-sf="participacao" value="' + esc(d.participacao || '') + '" placeholder="Ex.: CW 1 (50%)">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Retirada Mensal (Pró-labore + Div.) (R$)</label>' +
            '<input type="text" data-sf="retiradaMensal" data-money inputmode="decimal" value="' + esc(d.retiradaMensalRaw || (d.retiradaMensal ? Number(d.retiradaMensal).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '')) + '" placeholder="Ex.: 45.000">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Regime de Bens / Estado Civil</label>' +
            '<select data-sf="regimeBens">' +
              '<option value="a_confirmar"' + (reg === 'a_confirmar' ? ' selected' : '') + '>A confirmar na reunião</option>' +
              '<option value="comunhao_parcial"' + (reg === 'comunhao_parcial' ? ' selected' : '') + '>Comunhão Parcial de Bens</option>' +
              '<option value="comunhao_universal"' + (reg === 'comunhao_universal' ? ' selected' : '') + '>Comunhão Universal de Bens</option>' +
              '<option value="separacao_total"' + (reg === 'separacao_total' ? ' selected' : '') + '>Separação Total de Bens</option>' +
              '<option value="solteiro_divorciado"' + (reg === 'solteiro_divorciado' ? ' selected' : '') + '>Solteiro / Divorciado / Viúvo</option>' +
            '</select>' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Filhos / Herdeiros (qtd.)</label>' +
            '<input type="number" data-sf="filhos" min="0" step="1" value="' + esc(d.filhos !== undefined && d.filhos !== null ? d.filhos : '') + '" placeholder="Ex.: 2">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>Nome do Cônjuge / Companheiro(a)</label>' +
            '<input type="text" data-sf="conjugeNome" value="' + esc(d.conjugeNome || '') + '" placeholder="Se casado/união estável">' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label>CPF do Cônjuge <small style="font-weight:400;color:var(--tinta-3);">(opcional)</small></label>' +
            '<input type="text" data-sf="conjugeCpf" inputmode="numeric" value="' + esc(d.conjugeCpf || '') + '" placeholder="000.000.000-00">' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renumberSocios() {
    var list = $('b2b-socios-list');
    if (!list) return;
    list.querySelectorAll('.b2b-socio-item').forEach(function (item, idx) {
      var title = item.querySelector('.repeater-item-top strong');
      if (title) title.textContent = 'Sócio #' + (idx + 1);
    });
  }

  function addSocioRow(data) {
    var list = $('b2b-socios-list');
    if (!list) return;
    var idx = list.querySelectorAll('.b2b-socio-item').length + 1;
    list.insertAdjacentHTML('beforeend', tplSocio(data || {}, idx));
    var items = list.querySelectorAll('.b2b-socio-item');
    bindDynamicLabels(items[items.length - 1]);
  }

  function setSocios(arr) {
    var list = $('b2b-socios-list');
    if (!list) return;
    list.innerHTML = '';
    if (Array.isArray(arr) && arr.length > 0) {
      arr.forEach(function (s) { addSocioRow(s); });
    } else {
      addSocioRow({});
    }
  }

  function getSocios() {
    var list = $('b2b-socios-list');
    if (!list) return [];
    var out = [];
    list.querySelectorAll('.b2b-socio-item').forEach(function (item) {
      var nomeEl = item.querySelector('[data-sf="nome"]');
      var cpfEl = item.querySelector('[data-sf="cpf"]');
      var partEl = item.querySelector('[data-sf="participacao"]');
      var retEl = item.querySelector('[data-sf="retiradaMensal"]');
      var regEl = item.querySelector('[data-sf="regimeBens"]');
      var filEl = item.querySelector('[data-sf="filhos"]');
      var cnEl = item.querySelector('[data-sf="conjugeNome"]');
      var ccpfEl = item.querySelector('[data-sf="conjugeCpf"]');
      var retRaw = retEl ? retEl.value.trim() : '';
      var filStr = filEl ? filEl.value.trim() : '';
      var filNum = filStr !== '' ? parseInt(filStr, 10) : null;
      out.push({
        nome: nomeEl ? nomeEl.value.trim() : '',
        cpf: cpfEl ? cpfEl.value.trim() : '',
        participacao: partEl ? partEl.value.trim() : '',
        retiradaMensalRaw: retRaw,
        retiradaMensal: parseBRL(retRaw),
        regimeBens: regEl ? regEl.value : 'a_confirmar',
        filhos: (filNum !== null && !isNaN(filNum)) ? filNum : null,
        conjugeNome: cnEl ? cnEl.value.trim() : '',
        conjugeCpf: ccpfEl ? ccpfEl.value.trim() : ''
      });
    });
    return out;
  }

  // ==================== CÁLCULO PRINCIPAL EM TEMPO REAL ====================

  function getInputs() {
    var veiculos = getVeiculos();
    var qtdLeves = 0;
    var qtdUtil = 0;
    var qtdCaminhoes = 0;
    var valorFrotaLeves = 0;
    var valorFrotaUtil = 0;
    var valorFrotaCaminhoes = 0;
    var valorFrotaOperacional = 0;

    veiculos.forEach(function (v) {
      var temDado = v.valor > 0 || v.modelo !== '' || v.ano !== null;
      if (!temDado) return;
      if (v.categoria === 'utilitario') {
        qtdUtil += 1;
        valorFrotaUtil += v.valor;
      } else if (v.categoria === 'caminhao') {
        qtdCaminhoes += 1;
        valorFrotaCaminhoes += v.valor;
      } else {
        qtdLeves += 1;
        valorFrotaLeves += v.valor;
      }
      if (v.usoOperacional !== 'nao') {
        valorFrotaOperacional += v.valor;
      }
    });

    var valorTotalFrota = valorFrotaLeves + valorFrotaUtil + valorFrotaCaminhoes;

    var aluguelFrotaMensal = Math.round(valorTotalFrota * 0.03);

    var novasAquisicoes = parseBRL($('novas-aquisicoes').value);
    var pctOperacional = valorTotalFrota > 0
      ? Math.round((valorFrotaOperacional / valorTotalFrota) * 100)
      : 100;
    var regimeSpe = $('regime-spe').value; // 'presumido' | 'simples'
    var aliqSimples = Math.min(11, Math.max(6, parseFloat($('aliq-simples').value) || 6));
    var situacaoFrota = $('situacao-frota').value; // 'cnpj_principal' | 'cnpj_simples' | 'nova_spe'

    // Parte 2 (Imóveis individuais + Máquinas)
    var imoveisValidos = getImoveis().filter(function (im) {
      return im.valorMercado > 0 || im.aluguelMensal > 0 || im.descricao !== '';
    });
    var valGalpao = 0;
    var aluguelGalpaoMensal = 0;
    var situacaoGalpao = 'cpf_socios';
    imoveisValidos.forEach(function (im, idx) {
      valGalpao += im.valorMercado;
      aluguelGalpaoMensal += im.aluguelEfetivo;
      if (idx === 0) situacaoGalpao = im.proprietario;
    });
    var valMaquinas = parseBRL($('val-maquinas').value);

    // Parte 3
    var empresasValidas = getEmpresas().filter(function (e) {
      return e.nome !== '' || e.cnpj !== '';
    });
    var sociosValidos = getSocios().filter(function (s) {
      return s.nome !== '' || s.conjugeNome !== '';
    });
    var numSocios = Math.max(1, parseInt($('num-socios').value, 10) || (sociosValidos.length || 1));
    var faixaDividendos = $('faixa-dividendos').value; // 'ate_50k' | 'acima_50k'
    var valExcedenteDiv = parseBRL($('val-excedente-div').value);
    var qtdImoveisPF = Math.max(0, parseInt($('qtd-imoveis-pf').value, 10) || 0);
    var rendaAluguelPF = parseBRL($('renda-aluguel-pf').value);
    var regimeBens = $('regime-bens').value;
    var statusCadastral = $('status-cadastral').value;

    return {
      clienteNome: ($('b2b-cliente-nome').value || 'Cliente B2B').trim(),
      reuniaoData: $('b2b-reuniao-data').value || '',
      veiculos: veiculos.filter(function (v) { return v.valor > 0 || v.modelo !== '' || v.ano !== null; }),
      imoveis: imoveisValidos,
      empresas: empresasValidas,
      socios: sociosValidos,
      qtdLeves: qtdLeves,
      qtdUtil: qtdUtil,
      qtdCaminhoes: qtdCaminhoes,
      valorFrotaLeves: valorFrotaLeves,
      valorFrotaUtil: valorFrotaUtil,
      valorFrotaCaminhoes: valorFrotaCaminhoes,
      valorTotalFrota: valorTotalFrota,
      novasAquisicoes: novasAquisicoes,
      aluguelFrotaMensal: aluguelFrotaMensal,
      pctOperacional: pctOperacional,
      regimeSpe: regimeSpe,
      aliqSimples: aliqSimples,
      situacaoFrota: situacaoFrota,
      situacaoGalpao: situacaoGalpao,
      valGalpao: valGalpao,
      aluguelGalpaoMensal: aluguelGalpaoMensal,
      valMaquinas: valMaquinas,
      numSocios: numSocios,
      faixaDividendos: faixaDividendos,
      valExcedenteDiv: valExcedenteDiv,
      qtdImoveisPF: qtdImoveisPF,
      rendaAluguelPF: rendaAluguelPF,
      regimeBens: regimeBens,
      statusCadastral: statusCadastral
    };
  }

  function calculate(d) {
    // 1. IPVA MG (Lei 14.937/2003): 4% leves, 3% picapes/vans, 1% caminhões -> 1% na SPE Locadora
    var ipvaAtualAnual = (d.valorFrotaLeves * 0.04) + (d.valorFrotaUtil * 0.03) + (d.valorFrotaCaminhoes * 0.01);
    var ipvaSpeAnual = d.valorTotalFrota * 0.01;
    var econIpvaAnual = Math.max(0, ipvaAtualAnual - ipvaSpeAnual);
    var econIpvaMensal = econIpvaAnual / 12;

    // 2. Arbitragem na Locação de Frota (Lucro Real vs. SPE Locadora)
    var beneficioIrpjCsllMensal = d.aluguelFrotaMensal * 0.34;
    var creditoPisCofinsMensal = d.aluguelFrotaMensal * (d.pctOperacional / 100) * 0.0925;
    var beneficioBrutoFrotaMensal = beneficioIrpjCsllMensal + creditoPisCofinsMensal;

    var aliqSpe = d.regimeSpe === 'simples' ? (d.aliqSimples / 100) : 0.1453;
    var impostoSpeMensal = d.aluguelFrotaMensal * aliqSpe;

    var econFrotaMensal = beneficioBrutoFrotaMensal - impostoSpeMensal;
    var econFrotaAnual = econFrotaMensal * 12;

    // 3. Compra Direta / Frotista (Capex pontual 15%)
    var econCapex = d.novasAquisicoes * 0.15;

    // 4. Imóveis (Holding Imobiliária 11,33% vs. 34% Lucro Real / até 27,5% IRPF)
    var deducaoGalpaoMensal = 0;
    var cargaHoldingGalpaoMensal = 0;
    var econGalpaoMensal = 0;
    var econGalpaoAnual = 0;
    var econGalpaoVsIrpfMensal = 0;

    (d.imoveis || []).forEach(function (im) {
      var alug = im.aluguelEfetivo || 0;
      if (alug <= 0) return;
      if ((im.proprietario === 'cpf_socios' || im.proprietario === 'holding') && im.locadoOperacional === 'sim') {
        var ded = alug * 0.34;
        var ch = alug * 0.1133;
        deducaoGalpaoMensal += ded;
        cargaHoldingGalpaoMensal += ch;
        econGalpaoMensal += (ded - ch);
        econGalpaoVsIrpfMensal += alug * (0.275 - 0.1133);
      } else if (im.proprietario === 'cpf_socios' && im.locadoOperacional === 'nao' && im.aluguelMensal > 0) {
        // Imóvel PF locado a terceiros: economia de 27,5% IRPF -> 11,33% Holding
        deducaoGalpaoMensal += alug * 0.275;
        cargaHoldingGalpaoMensal += alug * 0.1133;
        econGalpaoMensal += alug * (0.275 - 0.1133);
      }
    });
    econGalpaoAnual = econGalpaoMensal * 12;

    // 5. Dividendos 2026 (Lei 15.270/2025) - 10% IRRF sobre excedente acima de R$ 50k/mês
    var irrfDivMensal = 0;
    if (d.faixaDividendos === 'acima_50k' && d.valExcedenteDiv > 0) {
      irrfDivMensal = d.numSocios * d.valExcedenteDiv * 0.10;
    }
    var econDivMensal = irrfDivMensal;
    var econDivAnual = econDivMensal * 12;

    // Totais Recorrentes
    var totalRecorrenteMensal = econIpvaMensal + econFrotaMensal + econGalpaoMensal + econDivMensal;
    var totalRecorrenteAnual = econIpvaAnual + econFrotaAnual + econGalpaoAnual + econDivAnual;

    // Quadro Comparativo Anual (Atual vs. Otimizada)
    var cargaFrotaAtualAnual = beneficioBrutoFrotaMensal * 12;
    var cargaFrotaOtimAnual = impostoSpeMensal * 12;
    var cargaGalpaoAtualAnual = deducaoGalpaoMensal * 12;
    var cargaGalpaoOtimAnual = cargaHoldingGalpaoMensal * 12;
    var cargaDivAtualAnual = econDivAnual;
    var cargaDivOtimAnual = 0;

    var totalCargaAtualAnual = ipvaAtualAnual + cargaFrotaAtualAnual + cargaGalpaoAtualAnual + cargaDivAtualAnual;
    var totalCargaOtimAnual = ipvaSpeAnual + cargaFrotaOtimAnual + cargaGalpaoOtimAnual + cargaDivOtimAnual;

    return {
      ipvaAtualAnual: ipvaAtualAnual,
      ipvaSpeAnual: ipvaSpeAnual,
      econIpvaAnual: econIpvaAnual,
      econIpvaMensal: econIpvaMensal,
      beneficioBrutoFrotaMensal: beneficioBrutoFrotaMensal,
      impostoSpeMensal: impostoSpeMensal,
      aliqSpePct: aliqSpe * 100,
      econFrotaMensal: econFrotaMensal,
      econFrotaAnual: econFrotaAnual,
      econCapex: econCapex,
      deducaoGalpaoMensal: deducaoGalpaoMensal,
      cargaHoldingGalpaoMensal: cargaHoldingGalpaoMensal,
      econGalpaoMensal: econGalpaoMensal,
      econGalpaoAnual: econGalpaoAnual,
      econGalpaoVsIrpfMensal: econGalpaoVsIrpfMensal,
      econDivMensal: econDivMensal,
      econDivAnual: econDivAnual,
      totalRecorrenteMensal: totalRecorrenteMensal,
      totalRecorrenteAnual: totalRecorrenteAnual,
      cargaFrotaAtualAnual: cargaFrotaAtualAnual,
      cargaFrotaOtimAnual: cargaFrotaOtimAnual,
      cargaGalpaoAtualAnual: cargaGalpaoAtualAnual,
      cargaGalpaoOtimAnual: cargaGalpaoOtimAnual,
      cargaDivAtualAnual: cargaDivAtualAnual,
      cargaDivOtimAnual: cargaDivOtimAnual,
      totalCargaAtualAnual: totalCargaAtualAnual,
      totalCargaOtimAnual: totalCargaOtimAnual
    };
  }

  // ==================== ATUALIZAÇÃO DA INTERFACE ====================

  function buildGovernanceItems(d, r) {
    var items = [];

    if (d.statusCadastral === 'compartilhado' || d.statusCadastral === 'parcial') {
      items.push({
        warn: true,
        title: '1. Segregação Urgente de Canais Cadastrais e Bancários',
        desc: 'Adotar e-mail, telefone, endereço comercial e conta bancária exclusivos para a nova SPE e para a segunda empresa operacional, eliminando risco de confusão patrimonial ou desconsideração de autonomia.'
      });
    } else {
      items.push({
        warn: false,
        title: '1. Manutenção da Independência Cadastral e Bancária',
        desc: 'Preservar e-mail, telefone, contabilidade e contas bancárias segregadas entre a empresa principal, a SPE Locadora e a empresa de manutenção/equipamentos.'
      });
    }

    items.push({
      warn: false,
      title: '2. Abertura da SPE Locadora Pura com Propósito Negocial (CNAEs Exclusivos)',
      desc: 'Constituir a SPE com objeto exclusivo de locação de veículos sem condutor (CNAEs 77.11-0-00 e 77.19-5-99), contratos formais, faturamento recorrente e gestão própria (substância econômica — CTN art. 116, parágrafo único), no regime ' +
        (d.regimeSpe === 'simples' ? 'Simples Nacional Anexo III (' + d.aliqSimples.toFixed(1).replace('.', ',') + '%)' : 'Lucro Presumido (14,53%)') +
        ', isenta de ISS pela SV 31 do STF.'
    });

    items.push({
      warn: false,
      title: '3. Protocolo SIARE — Formulário 06.01.23 na SEF-MG',
      desc: 'Solicitar enquadramento da alíquota reduzida de IPVA para 1% em Minas Gerais (Lei 14.937/2003), sem cobrança da taxa estadual de Regime Especial, antes do emplacamento ou transferência.'
    });

    var temPrincipal = d.situacaoFrota === 'cnpj_principal' || (d.veiculos || []).some(function (v) { return v.proprietario === 'cnpj_principal'; });
    var temSimples = d.situacaoFrota === 'cnpj_simples' || (d.veiculos || []).some(function (v) { return v.proprietario === 'cnpj_simples'; });
    if ((temPrincipal || temSimples) && d.valorTotalFrota > 0) {
      var gcRegra = temPrincipal && temSimples
        ? 'até 34% no Lucro Real e 15% a 22,5% no Simples Nacional (Lei 13.259/2016, exigindo >12m no imobilizado)'
        : (temSimples
          ? '15% a 22,5% no Simples Nacional (Lei 13.259/2016, apuração em separado e >12m no imobilizado)'
          : 'até 34% no Lucro Real');
      items.push({
        warn: true,
        title: '4. Análise Contábil Prévia da Frota (Valor Contábil × FIPE)',
        desc: 'Confrontar o valor contábil depreciado dos veículos atuais com a Tabela FIPE antes da transferência para a SPE, evitando ganho de capital tributado em ' + gcRegra + '.'
      });
    }

    var regimeLabel = {
      comunhao_parcial: 'Comunhão Parcial de Bens',
      comunhao_universal: 'Comunhão Universal de Bens',
      separacao_total: 'Separação Total de Bens'
    }[d.regimeBens] || 'Regime dos Sócios';

    items.push({
      warn: d.regimeBens !== 'separacao_total',
      title: '5. Proteção Societária Lícita e Acordo de Sócios (' + regimeLabel + ')',
      desc: d.regimeBens === 'separacao_total'
        ? 'Formalizar acordo de sócios prevendo regras de sucessão, avaliação de quotas e governança entre as empresas do grupo.'
        : 'Estruturar acordo de sócios e cláusulas de incomunicabilidade/impenhorabilidade nas quotas da Holding, mitigando riscos sucessórios e conjugais sobre o patrimônio operacional.'
    });

    if (d.qtdImoveisPF > 0 || d.rendaAluguelPF > 0) {
      items.push({
        warn: false,
        title: '6. Migração Oportuna de Imóveis Particulares na PF (' + d.qtdImoveisPF + ' imóvel/is)',
        desc: 'Avaliar integralização em Holding Patrimonial para reduzir a carga sobre aluguéis de até 27,5% (IRPF) para 11,33%–14,53%, além de organizar a sucessão sem inventário.'
      });
    }

    items.push({
      warn: false,
      title: 'Checklist Enxuto para Solicitar ao Contador',
      desc: '• Balancete contábil recente da empresa principal (Lucro Real); • Relação do ativo imobilizado e frota (custo contábil depreciado × FIPE); • Contratos sociais consolidados e últimas alterações.'
    });

    return items;
  }

  var PROPRIETARIO_LABELS = {
    cnpj_principal: 'Empresa principal (Lucro Real)',
    cnpj_simples: 'Empresa vinculada (Simples Nacional)',
    pessoa_fisica: 'Pessoa Física (sócios)',
    nova_spe: 'Aquisição direta (nova SPE)'
  };

  function formatCompraLabel(v) {
    var m = (v.dataCompra || '').match(/^(\d{4})-(\d{2})$/);
    if (!m) return '';
    var ano = parseInt(m[1], 10);
    var mes = parseInt(m[2], 10);
    var hoje = new Date();
    var meses = (hoje.getFullYear() - ano) * 12 + ((hoje.getMonth() + 1) - mes);
    var alerta = (v.proprietario === 'cnpj_simples' && meses >= 0 && meses < 12)
      ? ' — ATENÇÃO: <12m no imobilizado'
      : '';
    return 'Compra: ' + m[2] + '/' + m[1] + (meses >= 0 ? ' (' + meses + 'm' + alerta + ')' : '');
  }

  function renderPrintSummary(d, r, govItems) {
    var el = $('b2b-print-summary');
    if (!el) return;

    var situacaoFrotaTxt = {
      cnpj_principal: 'Registrada no CNPJ principal (Lucro Real)',
      cnpj_simples: 'Registrada em empresa vinculada (Simples Nacional)',
      nova_spe: 'Aquisição direta pela nova SPE'
    }[d.situacaoFrota] || 'Registrada no CNPJ principal';
    var regimeSpeTxt = d.regimeSpe === 'simples'
      ? 'Simples Nacional Anexo III (' + d.aliqSimples.toFixed(1).replace('.', ',') + '%)'
      : 'Lucro Presumido (14,53%)';
    var situacaoGalpaoTxt = {
      cpf_socios: 'Próprio no CPF dos sócios',
      cnpj_principal: 'Próprio no CNPJ da empresa principal',
      terceiros: 'Alugado de terceiros'
    }[d.situacaoGalpao] || '—';

    function formatQuitacaoLabel(v) {
      if (v.quitado === false || v.quitado === 'nao') {
        var dq = (v.dataQuitacao || '').match(/^(\d{4})-(\d{2})$/);
        var dqTxt = dq ? (dq[2] + '/' + dq[1]) : (v.dataQuitacao || '');
        return 'Não quitado/alienado' + (dqTxt ? ' • prev. ' + dqTxt : '');
      }
      return 'Quitado';
    }

    var linhasP1 = [];
    if (d.veiculos && d.veiculos.length > 0) {
      d.veiculos.forEach(function (v, idx) {
        var catLbl = v.categoria === 'utilitario'
          ? 'Picape/Van (3%)'
          : (v.categoria === 'caminhao' ? 'Caminhão (1%)' : 'Leve (4%)');
        var desc = (v.modelo || 'Veículo #' + (idx + 1)) + (v.ano ? ' (' + v.ano + ')' : '');
        var propLbl = PROPRIETARIO_LABELS[v.proprietario] || PROPRIETARIO_LABELS.cnpj_principal;
        var quitLbl = formatQuitacaoLabel(v);
        var dcLbl = formatCompraLabel(v);
        var vcTxt = v.valorContabil > 0 ? (' | Contábil: ' + formatBRL(v.valorContabil)) : '';
        var dcTxt = dcLbl ? (' | ' + dcLbl) : '';
        linhasP1.push(
          '<div><strong>' + esc(desc) + ' [' + catLbl + ' • ' + esc(propLbl) + ' • ' + esc(quitLbl) + ']:</strong> ' + formatBRL(v.valor) + esc(dcTxt) + vcTxt + '</div>'
        );
      });
    }
    if (d.valorTotalFrota > 0) {
      linhasP1.push('<div><strong>Valor Total da Frota (' + d.qtdLeves + ' leves, ' + d.qtdUtil + ' util., ' + d.qtdCaminhoes + ' cam.):</strong> ' + formatBRL(d.valorTotalFrota) + '</div>');
    }
    if (d.aluguelFrotaMensal > 0) {
      linhasP1.push('<div><strong>Locação Mensal Estimada:</strong> ' + formatBRL(d.aluguelFrotaMensal) + ' (' + d.pctOperacional + '% operacional)</div>');
    }
    if (d.novasAquisicoes > 0) {
      linhasP1.push('<div><strong>Novas Aquisições (12m):</strong> ' + formatBRL(d.novasAquisicoes) + ' (Capex -15%: ' + formatBRL(r.econCapex) + ')</div>');
    }
    linhasP1.push('<div><strong>Regime da SPE Locadora:</strong> ' + esc(regimeSpeTxt) + '</div>');
    linhasP1.push('<div><strong>Situação da Frota Atual:</strong> ' + esc(situacaoFrotaTxt) + '</div>');

    var linhasP2 = [];
    if (d.imoveis && d.imoveis.length > 0) {
      d.imoveis.forEach(function (im, idx) {
        var tipoLbl = IMOVEL_TIPO_LABELS[im.tipo] || im.tipo;
        var propLbl = IMOVEL_PROP_LABELS[im.proprietario] || im.proprietario;
        var desc = im.descricao || (tipoLbl + ' #' + (idx + 1));
        var vcTxt = im.valorContabil > 0 ? (' | Contábil: ' + formatBRL(im.valorContabil)) : '';
        var alugTxt = im.aluguelEfetivo > 0 ? (' | Aluguel/mês: ' + formatBRL(im.aluguelEfetivo)) : '';
        linhasP2.push(
          '<div><strong>' + esc(desc) + ' [' + esc(tipoLbl) + ' • ' + esc(propLbl) + ']:</strong> ' + formatBRL(im.valorMercado) + vcTxt + alugTxt + '</div>'
        );
      });
    }
    if (d.valGalpao > 0) {
      linhasP2.push('<div><strong>Total em Imóveis:</strong> ' + formatBRL(d.valGalpao) + (d.aluguelGalpaoMensal > 0 ? ' (Locação/mês: ' + formatBRL(d.aluguelGalpaoMensal) + ')' : '') + '</div>');
    }
    if (d.valMaquinas > 0) {
      linhasP2.push('<div><strong>Máquinas e Equipamentos:</strong> ' + formatBRL(d.valMaquinas) + '</div>');
    }

    var linhasP3 = [
      '<div><strong>Sócios:</strong> ' + d.numSocios + '</div>',
      '<div><strong>Dividendos / Sócio:</strong> ' + (d.faixaDividendos === 'acima_50k' ? 'Acima de R$ 50.000/mês' : 'Até R$ 50.000/mês') + '</div>'
    ];
    if (d.empresas && d.empresas.length > 0) {
      d.empresas.forEach(function (emp, idx) {
        var regLbl = EMPRESA_REGIME_LABELS[emp.regime] || emp.regime;
        linhasP3.push('<div><strong>Empresa #' + (idx + 1) + ':</strong> ' + esc(emp.nome || 'Sem nome') + (emp.cnpj ? ' (' + esc(emp.cnpj) + ')' : '') + ' · ' + esc(regLbl) + '</div>');
      });
    }
    if (d.socios && d.socios.length > 0) {
      d.socios.forEach(function (soc, idx) {
        var regSoc = SOCIO_REGIME_LABELS[soc.regimeBens] || soc.regimeBens;
        var conjTxt = soc.conjugeNome ? (' · Cônjuge: ' + esc(soc.conjugeNome)) : '';
        linhasP3.push('<div><strong>Sócio #' + (idx + 1) + ':</strong> ' + esc(soc.nome || 'Sem nome') + conjTxt + ' · ' + esc(regSoc) + '</div>');
      });
    }
    if (d.faixaDividendos === 'acima_50k' && d.valExcedenteDiv > 0) {
      linhasP3.push('<div><strong>Excedente / Sócio:</strong> ' + formatBRL(d.valExcedenteDiv) + '/mês</div>');
    }
    if (d.qtdImoveisPF > 0) {
      linhasP3.push('<div><strong>Imóveis Particulares (PF):</strong> ' + d.qtdImoveisPF + '</div>');
    }
    if (d.rendaAluguelPF > 0) {
      linhasP3.push('<div><strong>Aluguéis Particulares (PF):</strong> ' + formatBRL(d.rendaAluguelPF) + '/mês</div>');
    }

    var govHtml = govItems.map(function (item) {
      return '<li><strong>' + esc(item.title) + '</strong><span>' + esc(item.desc) + '</span></li>';
    }).join('');

    el.innerHTML =
      '<div class="b2b-print-section">' +
        '<h3>Premissas Levantadas — Parte 1: Frota e SPE Locadora Pura</h3>' +
        '<div class="b2b-print-kv">' + linhasP1.join('') + '</div>' +
      '</div>' +
      '<div class="b2b-print-section">' +
        '<h3>Premissas Levantadas — Parte 2: Galpão e Máquinas Industriais</h3>' +
        '<div class="b2b-print-kv">' + linhasP2.join('') + '</div>' +
      '</div>' +
      '<div class="b2b-print-section">' +
        '<h3>Premissas Levantadas — Parte 3: Sócios e Visão 2026</h3>' +
        '<div class="b2b-print-kv">' + linhasP3.join('') + '</div>' +
      '</div>' +
      '<div class="b2b-print-section">' +
        '<h3>Plano de Governança e Próximos Passos</h3>' +
        '<ul class="b2b-gov-list">' + govHtml + '</ul>' +
      '</div>';
  }

  function updateAll() {
    var d = getInputs();

    // Toggles condicionais de UI
    $('wrap-aliquota-simples').style.display = d.regimeSpe === 'simples' ? 'flex' : 'none';
    $('wrap-excedente-dividendos').style.display = d.faixaDividendos === 'acima_50k' ? 'flex' : 'none';

    var r = calculate(d);

    // Cabeçalho dinâmico do painel de resultados
    var dataFmt = formatDateBR(d.reuniaoData);
    $('res-meta-cliente').textContent = d.clienteNome + ' • Reunião de ' + dataFmt;

    var totalQtd = d.qtdLeves + d.qtdUtil + d.qtdCaminhoes;
    var badgeQtd = $('p1-resumo-qtd');
    if (badgeQtd) {
      badgeQtd.textContent = totalQtd + (totalQtd === 1 ? ' veículo cadastrado' : ' veículos cadastrados') +
        (totalQtd > 0 ? ' (' + d.qtdLeves + ' leves, ' + d.qtdUtil + ' util., ' + d.qtdCaminhoes + ' cam.)' : '');
    }

    // Mini KPIs Parte 1
    $('p1-valor-frota').textContent = formatBRL(d.valorTotalFrota);
    $('p1-ipva-econ').textContent = formatBRL(r.econIpvaAnual);
    $('p1-loc-liq').textContent = formatBRL(r.econFrotaMensal);

    // Mini KPIs Parte 2
    $('p2-deducao').textContent = formatBRL(r.deducaoGalpaoMensal);
    $('p2-holding').textContent = formatBRL(r.cargaHoldingGalpaoMensal);
    $('p2-econ-anual').textContent = formatBRL(r.econGalpaoAnual);

    // Nota Dividendos 2026
    var notaDiv = $('nota-dividendos-2026');
    if (d.faixaDividendos === 'acima_50k' && d.valExcedenteDiv > 0) {
      notaDiv.style.display = 'block';
      $('texto-dividendos-2026').innerHTML =
        'Com ' + d.numSocios + ' sócio(s) retirando <strong>' + formatBRL(d.valExcedenteDiv) + '/mês</strong> acima do limite de R$ 50.000/empresa na PF, a retenção estimada de 10% de IRRF seria de <strong>' + formatBRL(r.econDivMensal) + '/mês (' + formatBRL(r.econDivAnual) + '/ano)</strong>. Ao canalizar lucros isentos (PJ → PJ) via Holding para reinvestimento na frota ou imóveis, o grupo evita essa retenção.';
    } else {
      notaDiv.style.display = 'none';
    }

    // Painel Sticky Direito
    $('res-econ-anual').textContent = formatBRL(r.totalRecorrenteAnual) + ' / ano';
    $('res-econ-mensal').textContent = 'Equivalente a ' + formatBRL(r.totalRecorrenteMensal) + ' / mês';
    $('res-capex-econ').textContent = formatBRL(r.econCapex);

    $('brk-ipva').textContent = formatBRL(r.econIpvaAnual) + ' / ano';
    $('brk-frota').textContent = formatBRL(r.econFrotaAnual) + ' / ano';
    $('brk-galpao').textContent = formatBRL(r.econGalpaoAnual) + ' / ano';
    $('brk-dividendos').textContent = formatBRL(r.econDivAnual) + ' / ano';

    // Quadro Comparativo
    $('cmp-ipva-atual').textContent = formatBRL(r.ipvaAtualAnual);
    $('cmp-ipva-otim').textContent = formatBRL(r.ipvaSpeAnual);
    $('cmp-frota-atual').textContent = formatBRL(r.cargaFrotaAtualAnual);
    $('cmp-frota-otim').textContent = formatBRL(r.cargaFrotaOtimAnual);
    $('cmp-galpao-atual').textContent = formatBRL(r.cargaGalpaoAtualAnual);
    $('cmp-galpao-otim').textContent = formatBRL(r.cargaGalpaoOtimAnual);
    $('cmp-div-atual').textContent = formatBRL(r.cargaDivAtualAnual);
    $('cmp-div-otim').textContent = formatBRL(r.cargaDivOtimAnual);
    $('cmp-total-atual').textContent = formatBRL(r.totalCargaAtualAnual);
    $('cmp-total-otim').textContent = formatBRL(r.totalCargaOtimAnual);

    var govItems = buildGovernanceItems(d, r);

    // Atualiza título da página para sair limpo no nome do PDF e área de impressão
    document.title = 'Diagnóstico B2B — ' + d.clienteNome + ' | Raízes';
    renderPrintSummary(d, r, govItems);
    saveDraft(d, r);
  }

  // ==================== PERSISTÊNCIA, JSON, BRIEFING IA E ENVIO ====================

  var FIELD_IDS = [
    'b2b-cliente-nome', 'b2b-cliente-contato', 'b2b-reuniao-data',
    'novas-aquisicoes',
    'regime-spe', 'aliq-simples', 'situacao-frota',
    'val-maquinas',
    'num-socios', 'faixa-dividendos', 'val-excedente-div',
    'qtd-imoveis-pf', 'renda-aluguel-pf', 'regime-bens', 'status-cadastral'
  ];

  var CHECK_IDS = [];

  function collectB2BState(d, r) {
    var rawFields = {};
    FIELD_IDS.forEach(function (id) {
      var el = $(id);
      if (el) rawFields[id] = el.value;
    });
    var hp = $('b2b-honeypot');
    return {
      versao: 'raizes-b2b-1.0',
      cliente: d.clienteNome,
      contato: ($('b2b-cliente-contato') ? $('b2b-cliente-contato').value.trim() : ''),
      data_reuniao: d.reuniaoData,
      honeypot: hp ? hp.value : '',
      consent_lgpd: true,
      raw_fields: rawFields,
      veiculos: getVeiculos(),
      imoveis: getImoveis(),
      empresas: getEmpresas(),
      socios: getSocios(),
      inputs: d,
      resultados: r
    };
  }

  function applyB2BState(state) {
    if (!state || typeof state !== 'object') return false;
    var rf = state.raw_fields || {};
    FIELD_IDS.forEach(function (id) {
      var el = $(id);
      if (el && rf[id] !== undefined) {
        el.value = rf[id];
      }
    });
    var vList = state.veiculos || (state.inputs && state.inputs.veiculos);
    if (Array.isArray(vList)) {
      setVeiculos(vList);
    }
    var iList = state.imoveis || (state.inputs && state.inputs.imoveis);
    if (Array.isArray(iList) && iList.length > 0) {
      setImoveis(iList);
    } else if (state.inputs && state.inputs.valGalpao > 0) {
      setImoveis([{
        tipo: 'galpao_operacional',
        descricao: 'Galpão / Sede Operacional',
        proprietario: state.inputs.situacaoGalpao || 'cpf_socios',
        valorMercado: state.inputs.valGalpao,
        aluguelMensal: state.inputs.aluguelGalpaoMensal || '',
        locadoOperacional: 'sim',
        quitado: 'sim'
      }]);
    }
    var eList = state.empresas || (state.inputs && state.inputs.empresas);
    if (Array.isArray(eList) && eList.length > 0) {
      setEmpresas(eList);
    }
    var sList = state.socios || (state.inputs && state.inputs.socios);
    if (Array.isArray(sList) && sList.length > 0) {
      setSocios(sList);
    }
    return true;
  }

  function saveDraft(d, r) {
    try {
      var payload = collectB2BState(d, r);
      delete payload.honeypot;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      var badge = $('b2b-autosave-status');
      if (badge) {
        var now = new Date();
        var hh = String(now.getHours()).padStart(2, '0');
        var mm = String(now.getMinutes()).padStart(2, '0');
        var span = badge.querySelector('span:last-child');
        if (span) span.textContent = 'Salvo automaticamente às ' + hh + ':' + mm + ' neste dispositivo';
      }
    } catch (e) {
      // Ignora erro de quota/modo privado
    }
  }

  function loadDraft() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      var parsed = JSON.parse(raw);
      return applyB2BState(parsed);
    } catch (e) {
      return false;
    }
  }

  function showActionFeedback(msg, isError) {
    var box = $('b2b-action-feedback');
    if (!box) return;
    box.textContent = msg;
    box.className = 'form-feedback no-print ' + (isError ? 'err' : 'ok');
    box.style.display = 'block';
  }

  function buildIABriefing(d, r, govItems) {
    var contato = ($('b2b-cliente-contato') ? $('b2b-cliente-contato').value.trim() : '') || 'Não informado';
    var regimeSpeTxt = d.regimeSpe === 'simples'
      ? 'Simples Nacional Anexo III (' + d.aliqSimples.toFixed(1).replace('.', ',') + '%)'
      : 'Lucro Presumido (14,53%)';
    var sitFrotaTxt = {
      cnpj_principal: 'Já registrada no CNPJ principal (Lucro Real)',
      cnpj_simples: 'Já registrada em empresa vinculada (Simples Nacional)',
      nova_spe: 'Será adquirida diretamente pela nova SPE'
    }[d.situacaoFrota] || 'Já registrada no CNPJ principal';
    var sitGalpaoTxt = {
      cpf_socios: 'Próprio no CPF dos sócios',
      cnpj_principal: 'Próprio no CNPJ da empresa principal',
      terceiros: 'Alugado de terceiros'
    }[d.situacaoGalpao] || d.situacaoGalpao;

    var lines = [
      '# BRIEFING PARA ESTUDO TRIBUTÁRIO E SOCIETÁRIO (B2B) — ' + d.clienteNome,
      '',
      '- **Grupo / Cliente:** ' + d.clienteNome,
      '- **Contato:** ' + contato,
      '- **Data da Reunião:** ' + formatDateBR(d.reuniaoData),
      '- **Regime da Empresa Principal:** Lucro Real',
      '',
      '## 1. RESUMO EXECUTIVO DO IMPACTO ESTIMADO',
      '- **Economia Tributária Recorrente Anual:** ' + formatBRL(r.totalRecorrenteAnual) + ' (' + formatBRL(r.totalRecorrenteMensal) + '/mês)',
      '- **Economia Pontual em Capex (Frotista 15%):** ' + formatBRL(r.econCapex),
      '- **Detalhamento Anual:**',
      '  - Corte IPVA MG (4%/3% -> 1%): ' + formatBRL(r.econIpvaAnual),
      '  - Arbitragem Locação de Frota (líq.): ' + formatBRL(r.econFrotaAnual),
      '  - Arbitragem Locação de Galpão: ' + formatBRL(r.econGalpaoAnual),
      '  - Economia Dividendos (Lei 15.270/2025): ' + formatBRL(r.econDivAnual),
      '- **Quadro Comparativo Anual:** Cenário Atual ' + formatBRL(r.totalCargaAtualAnual) + ' vs. Estrutura Otimizada ' + formatBRL(r.totalCargaOtimAnual),
      '',
      '## 2. PREMISSAS LEVANTADAS NA REUNIÃO',
      '### Parte 1 — Frota Operacional e SPE Locadora Pura',
      '- Automóveis / Utilitários Leves (4% MG): ' + d.qtdLeves + ' un. | Subtotal: ' + formatBRL(d.valorFrotaLeves),
      '- Caminhonetes / Picapes / Vans / Furgões (3% MG): ' + d.qtdUtil + ' un. | Subtotal: ' + formatBRL(d.valorFrotaUtil),
      '- Caminhões / Cavalos Mecânicos (1% MG): ' + d.qtdCaminhoes + ' un. | Subtotal: ' + formatBRL(d.valorFrotaCaminhoes),
      '- Valor Total da Frota: ' + formatBRL(d.valorTotalFrota)
    ].concat(
      (d.veiculos || []).map(function (v, idx) {
        var catLbl = v.categoria === 'utilitario'
          ? 'Picape/Van 3%'
          : (v.categoria === 'caminhao' ? 'Caminhão 1%' : 'Leve 4%');
        var propLbl = PROPRIETARIO_LABELS[v.proprietario] || PROPRIETARIO_LABELS.cnpj_principal;
        var quitLbl = 'Quitado';
        if (v.quitado === false || v.quitado === 'nao') {
          var dq = (v.dataQuitacao || '').match(/^(\d{4})-(\d{2})$/);
          var dqTxt = dq ? (dq[2] + '/' + dq[1]) : (v.dataQuitacao || '');
          quitLbl = 'Não quitado (alienado' + (dqTxt ? ' — prev. quitação ' + dqTxt : '') + ')';
        }
        var dcLbl = formatCompraLabel(v);
        var dcTxt = dcLbl ? (' | ' + dcLbl) : '';
        var vcTxt = '';
        if (v.valorContabil > 0) {
          var diffCap = v.valor - v.valorContabil;
          vcTxt = ' | Contábil: ' + formatBRL(v.valorContabil) + ' (dif. FIPE-Contábil: ' + formatBRL(diffCap) + ')';
        }
        return '  - Veículo #' + (idx + 1) + ': ' + (v.modelo || 'Sem modelo') + (v.ano ? ' (' + v.ano + ')' : '') + ' | ' + catLbl + ' | ' + propLbl + ' | ' + quitLbl + dcTxt + ' | Mercado/FIPE: ' + formatBRL(v.valor) + vcTxt;
      })
    ).concat([
      '- Locação Mensal de Mercado Estimada: ' + formatBRL(d.aluguelFrotaMensal) + ' (' + d.pctOperacional + '% operacional p/ crédito de 9,25% PIS/COFINS)',
      '- Novas Aquisições (12 meses): ' + formatBRL(d.novasAquisicoes),
      '- Regime da SPE Locadora: ' + regimeSpeTxt + ' (isenta de ISS - SV 31 STF)',
      '- Situação da Frota Atual: ' + sitFrotaTxt,
      '',
      '### Parte 2 — Galpão Operacional, Imóveis e Máquinas',
      '- Total em Imóveis Cadastrados: ' + formatBRL(d.valGalpao) + ' (' + (d.imoveis || []).length + ' imóvel/is)',
      '- Locação Mensal Equivalente (Total): ' + formatBRL(d.aluguelGalpaoMensal)
    ].concat(
      (d.imoveis || []).map(function (im, idx) {
        var tipoLbl = IMOVEL_TIPO_LABELS[im.tipo] || im.tipo;
        var propLbl = IMOVEL_PROP_LABELS[im.proprietario] || im.proprietario;
        var vcTxt = im.valorContabil > 0 ? (' | Contábil/IRPF: ' + formatBRL(im.valorContabil)) : '';
        var quitLbl = (im.quitado === 'nao') ? ('Não quitado' + (im.dataQuitacao ? ' (prev. ' + im.dataQuitacao + ')' : '')) : 'Quitado';
        return '  - Imóvel #' + (idx + 1) + ': ' + (im.descricao || tipoLbl) + ' (' + tipoLbl + ') | ' + propLbl + ' | ' + quitLbl + ' | Mercado: ' + formatBRL(im.valorMercado) + vcTxt + ' | Aluguel/mês: ' + formatBRL(im.aluguelEfetivo);
      })
    ).concat([
      '- Máquinas e Equipamentos Industriais: ' + formatBRL(d.valMaquinas),
    ]).concat([
      '',
      '### Parte 3 — Empresas, Sócios, Cônjuges e Visão 2026',
      '- Empresas do Grupo: ' + (d.empresas || []).length
    ]).concat(
      (d.empresas || []).map(function (emp, idx) {
        var regLbl = EMPRESA_REGIME_LABELS[emp.regime] || emp.regime;
        var papLbl = EMPRESA_PAPEL_LABELS[emp.papel] || emp.papel;
        return '  - Empresa #' + (idx + 1) + ': ' + (emp.nome || 'Sem nome') + (emp.cnpj ? ' (CNPJ ' + emp.cnpj + ')' : '') + ' | ' + regLbl + ' | ' + papLbl + (emp.sociosResumo ? ' | Sócios: ' + emp.sociosResumo : '') + ' | Cadastro: ' + emp.cadastroIndependente;
      })
    ).concat([
      '- Sócios e Cônjuges (' + (d.socios || []).length + ' cadastrados / ' + d.numSocios + ' considerados no cálculo):'
    ]).concat(
      (d.socios || []).map(function (soc, idx) {
        var regSoc = SOCIO_REGIME_LABELS[soc.regimeBens] || soc.regimeBens;
        var conjTxt = soc.conjugeNome ? (' | Cônjuge: ' + soc.conjugeNome + (soc.conjugeCpf ? ' (CPF ' + soc.conjugeCpf + ')' : '')) : '';
        var filTxt = (soc.filhos !== null && soc.filhos !== undefined) ? (' | Filhos: ' + soc.filhos) : '';
        var retTxt = soc.retiradaMensal > 0 ? (' | Retirada: ' + formatBRL(soc.retiradaMensal) + '/mês') : '';
        return '  - Sócio #' + (idx + 1) + ': ' + (soc.nome || 'Sem nome') + (soc.participacao ? ' [' + soc.participacao + ']' : '') + ' | ' + regSoc + conjTxt + filTxt + retTxt;
      })
    ).concat([
      '- Retirada Média por Sócio: ' + (d.faixaDividendos === 'acima_50k' ? 'Acima de R$ 50.000/mês' : 'Até R$ 50.000/mês') +
        (d.faixaDividendos === 'acima_50k' ? ' (excedente informado: ' + formatBRL(d.valExcedenteDiv) + '/mês por sócio)' : ''),
      '- Imóveis Particulares na PF: ' + d.qtdImoveisPF + ' | Renda Aluguéis PF: ' + formatBRL(d.rendaAluguelPF) + '/mês',
      '- Regime de Bens Predominante: ' + d.regimeBens,
      '- Independência Cadastral de Empresas Vinculadas: ' + d.statusCadastral,
      '',
      '## 3. PLANO DE GOVERNANÇA E PRÓXIMOS PASSOS'
    ]));

    govItems.forEach(function (g) {
      lines.push('- **' + g.title + ':** ' + g.desc);
    });

    lines.push('');
    lines.push('---');
    lines.push('*Instrução sugerida p/ IA:* Com base estritamente nos números acima (sem alterar alíquotas calculadas), estruture um Estudo de Impacto Tributário e Planejamento Societário completo para apresentação executiva aos sócios na próxima reunião, detalhando riscos, propósito negocial (CTN art. 116 § único), cronograma de implantação e documentos necessários.');

    return lines.join('\n');
  }

  function exportJSON() {
    var d = getInputs();
    var r = calculate(d);
    var state = collectB2BState(d, r);
    delete state.honeypot;
    var slug = d.clienteNome.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cliente';
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'diagnostico-b2b-' + slug + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showActionFeedback('Arquivo .json salvo com sucesso para a pasta do cliente!', false);
  }

  function dispatchToSaasAndEmail() {
    var d = getInputs();
    var r = calculate(d);
    var govItems = buildGovernanceItems(d, r);
    var payload = collectB2BState(d, r);
    var briefing = buildIABriefing(d, r, govItems);

    showActionFeedback('Enviando diagnóstico B2B para o sistema e para contato@raizes.agr.br...', false);

    var saasPromise = fetch(SAAS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then(function (resp) { return resp.ok ? resp.json() : null; })
      .catch(function () { return null; });

    var emailPayload = {
      _subject: 'Diagnóstico B2B — ' + d.clienteNome + ' (' + formatDateBR(d.reuniaoData) + ')',
      _template: 'table',
      _captcha: 'false',
      cliente_grupo: d.clienteNome,
      contato: payload.contato || '—',
      data_reuniao: formatDateBR(d.reuniaoData),
      economia_recorrente_anual: formatBRL(r.totalRecorrenteAnual),
      economia_capex_frotista: formatBRL(r.econCapex),
      briefing_para_ia: briefing,
      json_sistema_b2b: JSON.stringify(payload)
    };

    var emailPromise = fetch('https://formsubmit.co/ajax/contato@raizes.agr.br', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(emailPayload)
    })
      .then(function (resp) { return resp.ok; })
      .catch(function () { return false; });

    Promise.all([saasPromise, emailPromise]).then(function (results) {
      var saasRes = results[0];
      var emailOk = results[1];
      if (saasRes && saasRes.ok && emailOk) {
        showActionFeedback('Caso criado no SaaS (ID ' + saasRes.caso_id + ') e cópia enviada para contato@raizes.agr.br!', false);
      } else if (saasRes && saasRes.ok) {
        showActionFeedback('Caso criado no SaaS com sucesso (ID ' + saasRes.caso_id + ')!', false);
      } else if (emailOk) {
        showActionFeedback('Diagnóstico e JSON enviados para contato@raizes.agr.br! (SaaS offline no momento — importe o .json quando quiser.)', false);
      } else {
        var subject = encodeURIComponent('Diagnóstico B2B — ' + d.clienteNome);
        var body = encodeURIComponent(briefing + '\n\n--- JSON RAIZES-B2B-1.0 ---\n' + JSON.stringify(payload));
        window.location.href = 'mailto:contato@raizes.agr.br?subject=' + subject + '&body=' + body;
        showActionFeedback('Abrindo aplicativo de e-mail com o briefing e JSON preenchidos.', false);
      }
    });
  }

  // ==================== EXEMPLO & LIMPAR ====================

  function loadExample() {
    $('b2b-cliente-nome').value = 'Grupo CW';
    if ($('b2b-cliente-contato')) $('b2b-cliente-contato').value = '(31) 99999-0000';
    setVeiculos([
      { categoria: 'leve', modelo: 'VW Polo Track', ano: 2024, valor: 88000 },
      { categoria: 'leve', modelo: 'Fiat Argo Drive', ano: 2023, valor: 82000 },
      { categoria: 'utilitario', modelo: 'Toyota Hilux SRX 4x4', ano: 2025, valor: 310000 },
      { categoria: 'utilitario', modelo: 'Fiat Strada Freedom CD', ano: 2024, valor: 125000 }
    ]);
    $('novas-aquisicoes').value = '600.000';
    $('regime-spe').value = 'presumido';
    $('situacao-frota').value = 'cnpj_principal';

    setImoveis([
      {
        tipo: 'galpao_operacional',
        descricao: 'Galpão / Sede Operacional',
        proprietario: 'cpf_socios',
        valorMercado: 3500000,
        aluguelMensal: 24500,
        locadoOperacional: 'sim',
        quitado: 'sim'
      }
    ]);
    $('val-maquinas').value = '1.200.000';

    setEmpresas(DEFAULT_EMPRESAS_CW);
    setSocios(DEFAULT_SOCIOS_CW);
    $('num-socios').value = String(DEFAULT_SOCIOS_CW.length);
    $('faixa-dividendos').value = 'acima_50k';
    $('val-excedente-div').value = '30.000';
    $('qtd-imoveis-pf').value = '4';
    $('renda-aluguel-pf').value = '18.000';
    $('regime-bens').value = 'comunhao_parcial';
    $('status-cadastral').value = 'compartilhado';

    updateAll();
  }

  function clearAll() {
    if (!window.confirm('Deseja zerar os campos deste diagnóstico B2B?')) return;
    localStorage.removeItem(STORAGE_KEY);
    $('b2b-form').reset();
    if ($('b2b-cliente-contato')) $('b2b-cliente-contato').value = '';
    setVeiculos([{}]);
    setImoveis([{}]);
    setEmpresas([{}]);
    setSocios([{}]);
    $('num-socios').value = '1';
    updateAll();
  }

  // ==================== INICIALIZAÇÃO ====================

  document.addEventListener('DOMContentLoaded', function () {
    initChrome();
    var restored = loadDraft();
    if (!restored || !$('b2b-veiculos-list').querySelector('.b2b-veiculo-item')) {
      setVeiculos([{}]);
    }
    if (!restored || !$('b2b-imoveis-list').querySelector('.b2b-imovel-item')) {
      setImoveis([{}]);
    }
    if (!restored || !$('b2b-empresas-list').querySelector('.b2b-empresa-item')) {
      setEmpresas(DEFAULT_EMPRESAS_CW);
    }
    if (!restored || !$('b2b-socios-list').querySelector('.b2b-socio-item')) {
      setSocios(DEFAULT_SOCIOS_CW);
    }

    var btnAddVeic = $('btn-add-veiculo-b2b');
    if (btnAddVeic) {
      btnAddVeic.addEventListener('click', function () {
        addVeiculoRow({});
        updateAll();
      });
    }

    var listVeic = $('b2b-veiculos-list');
    if (listVeic) {
      listVeic.addEventListener('click', function (ev) {
        var rm = ev.target.closest('[data-remove-veiculo]');
        if (!rm) return;
        var item = rm.closest('.b2b-veiculo-item');
        if (item) {
          item.remove();
          renumberVeiculos();
          updateAll();
        }
      });
      listVeic.addEventListener('change', function (ev) {
        if (ev.target && ev.target.matches('[data-vf="quitado"]')) {
          var item = ev.target.closest('.b2b-veiculo-item');
          var wrap = item ? item.querySelector('.b2b-quitacao-wrap') : null;
          if (wrap) wrap.style.display = ev.target.value === 'nao' ? 'grid' : 'none';
        }
        handleFipeEvent(ev);
      });
    }

    var btnAddImov = $('btn-add-imovel-b2b');
    if (btnAddImov) {
      btnAddImov.addEventListener('click', function () {
        addImovelRow({});
        updateAll();
      });
    }

    var listImov = $('b2b-imoveis-list');
    if (listImov) {
      listImov.addEventListener('click', function (ev) {
        var rm = ev.target.closest('[data-remove-imovel]');
        if (!rm) return;
        var item = rm.closest('.b2b-imovel-item');
        if (item) {
          item.remove();
          renumberImoveis();
          updateAll();
        }
      });
      listImov.addEventListener('change', function (ev) {
        if (ev.target && ev.target.matches('[data-if="quitado"]')) {
          var item = ev.target.closest('.b2b-imovel-item');
          var wrap = item ? item.querySelector('.b2b-quitacao-wrap') : null;
          if (wrap) wrap.style.display = ev.target.value === 'nao' ? 'grid' : 'none';
        }
      });
    }

    var btnAddEmp = $('btn-add-empresa-b2b');
    if (btnAddEmp) {
      btnAddEmp.addEventListener('click', function () {
        addEmpresaRow({});
        updateAll();
      });
    }

    var listEmp = $('b2b-empresas-list');
    if (listEmp) {
      listEmp.addEventListener('click', function (ev) {
        var rm = ev.target.closest('[data-remove-empresa]');
        if (!rm) return;
        var item = rm.closest('.b2b-empresa-item');
        if (item) {
          item.remove();
          renumberEmpresas();
          updateAll();
        }
      });
    }

    var btnAddSoc = $('btn-add-socio-b2b');
    if (btnAddSoc) {
      btnAddSoc.addEventListener('click', function () {
        addSocioRow({});
        var qtdSoc = $('b2b-socios-list').querySelectorAll('.b2b-socio-item').length;
        if (qtdSoc > 0 && $('num-socios')) $('num-socios').value = String(qtdSoc);
        updateAll();
      });
    }

    var listSoc = $('b2b-socios-list');
    if (listSoc) {
      listSoc.addEventListener('click', function (ev) {
        var rm = ev.target.closest('[data-remove-socio]');
        if (!rm) return;
        var item = rm.closest('.b2b-socio-item');
        if (item) {
          item.remove();
          renumberSocios();
          var qtdSoc = listSoc.querySelectorAll('.b2b-socio-item').length;
          if (qtdSoc > 0 && $('num-socios')) $('num-socios').value = String(qtdSoc);
          updateAll();
        }
      });
    }

    // Abas e botões de navegação entre as 3 etapas
    document.querySelectorAll('[data-b2b-step]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchB2BStep(btn.getAttribute('data-b2b-step'));
      });
    });
    document.querySelectorAll('[data-b2b-goto]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchB2BStep(btn.getAttribute('data-b2b-goto'));
        window.scrollTo({ top: 220, behavior: 'smooth' });
      });
    });

    // Toggle Scroll Contínuo
    var toggleAll = $('b2b-toggle-all');
    if (toggleAll) {
      toggleAll.addEventListener('change', function () {
        var col = document.querySelector('.b2b-form-col');
        if (col) col.classList.toggle('b2b-show-all', toggleAll.checked);
      });
    }

    // Recalcular em tempo real em qualquer input/select
    var watchRoot = document.querySelector('main');
    if (watchRoot) {
      watchRoot.addEventListener('input', updateAll);
      watchRoot.addEventListener('change', function (ev) {
        if (ev.target && ev.target.hasAttribute('data-money')) {
          formatMoneyInput(ev.target);
        }
        updateAll();
      });
    }

    $('btn-b2b-exemplo').addEventListener('click', loadExample);
    $('btn-b2b-limpar').addEventListener('click', clearAll);

    var btnExportJson = $('btn-b2b-export-json');
    if (btnExportJson) btnExportJson.addEventListener('click', exportJSON);

    var inpImport = $('input-b2b-import-json');
    if (inpImport) {
      inpImport.addEventListener('change', function (ev) {
        var file = ev.target.files && ev.target.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function (e) {
          try {
            var parsed = JSON.parse(e.target.result);
            if (applyB2BState(parsed)) {
              updateAll();
              showActionFeedback('Diagnóstico B2B importado com sucesso!', false);
            } else {
              showActionFeedback('Arquivo JSON não reconhecido.', true);
            }
          } catch (err) {
            showActionFeedback('Não foi possível ler o arquivo JSON selecionado.', true);
          }
        };
        reader.readAsText(file);
      });
    }

    var btnSendSaas = $('btn-b2b-send-saas');
    if (btnSendSaas) btnSendSaas.addEventListener('click', dispatchToSaasAndEmail);

    function triggerExportPDF() {
      updateAll();
      window.print();
    }
    $('btn-export-pdf').addEventListener('click', triggerExportPDF);
    $('btn-export-pdf-bottom').addEventListener('click', triggerExportPDF);

    updateAll();
  });
})();
