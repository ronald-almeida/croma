# Checkout Mundial Cromo + PayShark

Checkout PIX preparado para Vercel.

## Valores

- Curso principal: R$ 297,00
- Calculadora de Prestação de Serviço: R$ 97,00
- Curso de Galvanização/Zincagem: R$ 97,00
- Curso de Pintura Eletrostática: R$ 97,00

O backend calcula o total com base apenas nas flags dos upsells. O frontend não envia valores.

## Variável de ambiente

Configure na Vercel:

`PAYSHARK_API_KEY`

## Endpoint

`POST /api/create-pix`

Todos os itens são enviados como `DIGITAL`; nenhum bloco `delivery` é enviado.
