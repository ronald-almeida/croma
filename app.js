const form = document.getElementById('checkoutForm');
const generateBtn = document.getElementById('generatePixBtn');
const formMessage = document.getElementById('formMessage');
const checkoutTotal = document.getElementById('checkoutTotal');
const modal = document.getElementById('pixModal');
const modalTotal = document.getElementById('modalTotal');
const modalQr = document.getElementById('modalQr');
const pixCodeField = document.getElementById('pixCode');
const copyModalBtn = document.getElementById('copyPixModalBtn');

const upsellCalculator = document.getElementById('upsellCalculator');
const upsellGalvanizing = document.getElementById('upsellGalvanizing');
const upsellPainting = document.getElementById('upsellPainting');

const BASE_AMOUNT = 29700;
const UPSELL_AMOUNT = 9700;
let currentPixCode = '';

function onlyDigits(value = '') {
  return String(value).replace(/\D/g, '');
}

function money(cents) {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function selectedUpsells() {
  return {
    calculator: upsellCalculator.checked,
    galvanizing: upsellGalvanizing.checked,
    painting: upsellPainting.checked
  };
}

function currentTotal() {
  const selected = Object.values(selectedUpsells()).filter(Boolean).length;
  return BASE_AMOUNT + selected * UPSELL_AMOUNT;
}

function updateTotal() {
  checkoutTotal.textContent = money(currentTotal());
}

function setMessage(message = '', type = '') {
  formMessage.textContent = message;
  formMessage.className = `form-message ${type}`.trim();
}

function validate() {
  const name = document.getElementById('name').value.trim();
  const email = document.getElementById('email').value.trim().toLowerCase();
  const emailConfirm = document.getElementById('emailConfirm').value.trim().toLowerCase();
  const taxId = onlyDigits(document.getElementById('taxId').value);
  const phone = onlyDigits(document.getElementById('phone').value);

  if (name.length < 3 || !name.includes(' ')) return { error: 'Informe seu nome completo.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Informe um e-mail válido.' };
  if (email !== emailConfirm) return { error: 'Os e-mails informados não são iguais.' };
  if (![11, 14].includes(taxId.length)) return { error: 'Informe um CPF ou CNPJ válido.' };
  if (![10, 11].includes(phone.length)) return { error: 'Informe um telefone válido com DDD.' };

  return { name, email, taxId, phone, upsells: selectedUpsells() };
}

function renderDetails(details) {
  if (!details) return '';
  if (Array.isArray(details)) {
    return details.map((item) => item?.message || item?.field || String(item)).filter(Boolean).join(' | ');
  }
  if (typeof details === 'object') {
    return Object.entries(details)
      .map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
      .join(' | ');
  }
  return String(details);
}

function openModal() {
  modal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  modal.classList.add('hidden');
  document.body.style.overflow = '';
}

function renderQr(pixCode) {
  modalQr.innerHTML = '';
  if (typeof QRCode !== 'function') throw new Error('Não foi possível carregar o gerador de QR Code.');
  new QRCode(modalQr, {
    text: pixCode,
    width: 230,
    height: 230,
    correctLevel: QRCode.CorrectLevel.M
  });
}

async function copyPix() {
  if (!currentPixCode) return;
  try {
    await navigator.clipboard.writeText(currentPixCode);
  } catch {
    const helper = document.createElement('textarea');
    helper.value = currentPixCode;
    helper.style.position = 'fixed';
    helper.style.opacity = '0';
    document.body.appendChild(helper);
    helper.select();
    document.execCommand('copy');
    helper.remove();
  }
  const original = copyModalBtn.textContent;
  copyModalBtn.textContent = 'Código Pix copiado!';
  setTimeout(() => { copyModalBtn.textContent = original; }, 1800);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage('');

  const data = validate();
  if (data.error) {
    setMessage(data.error, 'error');
    return;
  }

  const originalText = generateBtn.textContent;
  generateBtn.disabled = true;
  generateBtn.textContent = 'Gerando Pix...';

  try {
    const response = await fetch('/api/create-pix', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: data.name,
        email: data.email,
        taxId: data.taxId,
        phone: data.phone,
        upsells: data.upsells
      })
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) {
      const details = renderDetails(result.details);
      throw new Error([result.message || 'Não foi possível gerar o Pix.', details].filter(Boolean).join(' — '));
    }

    currentPixCode = result.pixCode;
    pixCodeField.value = currentPixCode;
    modalTotal.textContent = money(result.amount);
    renderQr(currentPixCode);
    setMessage('Pix gerado com sucesso.', 'success');
    openModal();
  } catch (error) {
    console.error(error);
    setMessage(error.message || 'Erro ao gerar o Pix.', 'error');
  } finally {
    generateBtn.disabled = false;
    generateBtn.textContent = originalText;
  }
});

[upsellCalculator, upsellGalvanizing, upsellPainting].forEach((input) => {
  input.addEventListener('change', updateTotal);
});

document.getElementById('taxId').addEventListener('input', (event) => {
  event.target.value = onlyDigits(event.target.value).slice(0, 14);
});

document.getElementById('phone').addEventListener('input', (event) => {
  event.target.value = onlyDigits(event.target.value).slice(0, 11);
});

copyModalBtn.addEventListener('click', copyPix);
document.querySelectorAll('[data-close-modal]').forEach((item) => item.addEventListener('click', closeModal));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !modal.classList.contains('hidden')) closeModal();
});

updateTotal();
