const API_BASE = 'https://api.gatewaypayshark.com.br';

const BASE_PRODUCT = Object.freeze({
  name: 'Curso Completo de Banho de Cromo - Mundial Cromo',
  description: 'Curso Completo de Banho de Cromo - Mundial Cromo',
  amount: 29700,
  currency: 'BRL',
  type: 'DIGITAL'
});

const UPSELLS = Object.freeze({
  calculator: Object.freeze({
    name: 'Calculadora de Prestação de Serviço',
    amount: 9700,
    type: 'DIGITAL'
  }),
  galvanizing: Object.freeze({
    name: 'Curso de Galvanização/Zincagem',
    amount: 9700,
    type: 'DIGITAL'
  }),
  painting: Object.freeze({
    name: 'Curso de Pintura Eletrostática',
    amount: 9700,
    type: 'DIGITAL'
  })
});

function digits(value = '') {
  return String(value).replace(/\D/g, '');
}

function validEmail(value = '') {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value).trim());
}

function validTaxId(value = '') {
  return [11, 14].includes(digits(value).length);
}

function validPhone(value = '') {
  return [10, 11].includes(digits(value).length);
}

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body); } catch { return {}; }
}

function makeExternalRef() {
  return `mundial_cromo_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeUpsells(input = {}) {
  return {
    calculator: input?.calculator === true,
    galvanizing: input?.galvanizing === true,
    painting: input?.painting === true
  };
}

function buildOrder(upsells) {
  const items = [{
    quantity: 1,
    name: BASE_PRODUCT.name,
    price: BASE_PRODUCT.amount,
    type: BASE_PRODUCT.type
  }];

  let amount = BASE_PRODUCT.amount;
  const selectedNames = [];

  for (const [key, selected] of Object.entries(upsells)) {
    if (!selected) continue;
    const product = UPSELLS[key];
    if (!product) continue;

    amount += product.amount;
    selectedNames.push(product.name);
    items.push({
      quantity: 1,
      name: product.name,
      price: product.amount,
      type: product.type
    });
  }

  return { amount, items, selectedNames };
}

module.exports = async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    return res.status(200).json({
      success: true,
      service: 'create-pix',
      product: BASE_PRODUCT.name,
      baseAmount: BASE_PRODUCT.amount,
      upsellAmount: 9700,
      apiKeyConfigured: Boolean(String(process.env.PAYSHARK_API_KEY || '').trim())
    });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ success: false, message: 'Método não permitido.' });
  }

  try {
    const apiKey = String(process.env.PAYSHARK_API_KEY || '').trim();
    if (!apiKey) {
      console.error('PAYSHARK_API_KEY não configurada na Vercel.');
      return res.status(500).json({ success: false, message: 'Configuração de pagamento indisponível.' });
    }

    const body = parseBody(req);
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const taxId = digits(body.taxId);
    let phone = digits(body.phone);

    // PayShark espera telefone nacional com DDD; não enviamos DDI 55.
    if ((phone.length === 12 || phone.length === 13) && phone.startsWith('55')) {
      phone = phone.slice(2);
    }

    if (name.length < 3) return res.status(400).json({ success: false, message: 'Informe seu nome completo.' });
    if (!validEmail(email)) return res.status(400).json({ success: false, message: 'Informe um e-mail válido.' });
    if (!validTaxId(taxId)) return res.status(400).json({ success: false, message: 'Informe um CPF ou CNPJ válido.' });
    if (!validPhone(phone)) return res.status(400).json({ success: false, message: 'Informe um telefone válido.' });

    const upsells = normalizeUpsells(body.upsells);
    const order = buildOrder(upsells);
    const externalRef = makeExternalRef();

    // O cliente nunca envia preço. O servidor calcula o total a partir de flags booleanas.
    const payload = {
      amount: order.amount,
      currency: BASE_PRODUCT.currency,
      method: 'PIX',
      description: order.selectedNames.length
        ? `${BASE_PRODUCT.description} + ${order.selectedNames.join(' + ')}`
        : BASE_PRODUCT.description,
      externalRef,
      payer: { name, taxId, email, phone },
      items: order.items
    };

    // Todos os produtos deste checkout são digitais. Não enviamos delivery/address,
    // evitando validações de endereço quando um upsell é selecionado.

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let providerResponse;

    try {
      providerResponse = await fetch(`${API_BASE}/v1/payment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }

    const raw = await providerResponse.text();
    let data = {};
    try { data = raw ? JSON.parse(raw) : {}; }
    catch { data = { message: raw || 'Resposta inválida do gateway.' }; }

    if (!providerResponse.ok) {
      console.error('Erro PayShark:', providerResponse.status, data);
      const details = data?.errors || data?.error || data?.details || null;
      const message = data?.message || data?.errorMessage || 'Não foi possível gerar o Pix.';

      return res.status(providerResponse.status >= 500 ? 502 : providerResponse.status).json({
        success: false,
        message,
        gatewayStatus: providerResponse.status,
        details
      });
    }

    const pixCode = data?.data?.copypaste;
    if (!pixCode) {
      console.error('Resposta PayShark sem data.copypaste:', data);
      return res.status(502).json({ success: false, message: 'O gateway não retornou o código Pix.' });
    }

    return res.status(200).json({
      success: true,
      paymentId: data?.id || null,
      externalRef,
      amount: order.amount,
      selectedUpsells: upsells,
      pixCode
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      return res.status(504).json({ success: false, message: 'O serviço de pagamento demorou para responder. Tente novamente.' });
    }

    console.error('Erro interno ao criar pagamento:', error);
    return res.status(500).json({ success: false, message: 'Erro interno ao gerar o Pix. Tente novamente.' });
  }
};
