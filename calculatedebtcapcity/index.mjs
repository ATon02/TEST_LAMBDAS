import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";

const sesClient = new SESClient({ region: "us-east-1" });
const sqsClient = new SQSClient({ region: "us-east-1" });

const RESULT_QUEUE_URL = "url_sqs";

function calculateMonthlyInstallment(P, annualRate, n) {
  const i = annualRate / 12; 
  return (P * i) / (1 - Math.pow(1 + i, -n));
}

function generatePaymentPlan(P, annualRate, n, monthlyInstallment) {
  const i = annualRate / 12;
  let balance = P;
  const plan = [];

  for (let month = 1; month <= n; month++) {
    const interest = balance * i;
    const principal = monthlyInstallment - interest;
    balance -= principal;

    plan.push({
      month,
      installment: monthlyInstallment.toFixed(2),
      principal: principal.toFixed(2),
      interest: interest.toFixed(2),
      remainingBalance: Math.max(balance, 0).toFixed(2),
    });
  }

  return plan;
}

export const handler = async (event) => {
  try {
    for (const record of event.Records) {
      const message = JSON.parse(record.body);

      const current = message.currentRequest;
      const active = message.activeRequests || [];
      const monthlyIncome = message.monthlyIncome;

      const currentDebt = active.reduce((sum, req) => {
        return (
          sum +
          calculateMonthlyInstallment(req.amount, req.interestRate, req.deadline)
        );
      }, 0);

      const newInstallment = calculateMonthlyInstallment(
        current.amount,
        current.interestRate,
        current.deadline
      );

      const maxCapacity = monthlyIncome * 0.35;
      const availableCapacity = maxCapacity - currentDebt;

      let decision = "RECHAZADO";
      let statusId = 3;

      if (newInstallment <= availableCapacity) {
        if (current.amount > monthlyIncome * 5) {
          decision = "REVISIÓN MANUAL";
          statusId = 5;
        } else {
          decision = "APROBADO";
          statusId = 2;
        }
      }

      let emailBody = `
Hola,

Hemos evaluado tu solicitud ${current.requestId} de préstamo:

Monto solicitado: $${current.amount}
Plazo: ${current.deadline} meses
Tasa de interés: ${(current.interestRate * 100).toFixed(2)}%
Ingreso mensual: $${monthlyIncome}

Deuda actual mensual: $${currentDebt.toFixed(2)}
Nueva cuota estimada: $${newInstallment.toFixed(2)}
Capacidad máxima (35%): $${maxCapacity.toFixed(2)}
Capacidad disponible: $${availableCapacity.toFixed(2)}

DECISIÓN: ${decision}
`;

      if (decision === "APROBADO") {
        const plan = generatePaymentPlan(
          current.amount,
          current.interestRate,
          current.deadline,
          newInstallment
        );
        emailBody += `

Plan de Pagos:
${plan
  .map(
    (p) =>
      `Mes ${p.month}: Cuota $${p.installment} (Capital: $${p.principal}, Interés: $${p.interest}, Saldo: $${p.remainingBalance})`
  )
  .join("\n")}`;
      }

      const emailParams = {
        Destination: { ToAddresses: [current.email] },
        Message: {
          Body: { Text: { Data: emailBody } },
          Subject: { Data: `Resultado de tu solicitud ${current.requestId} de préstamo` },
        },
        Source: "anderson.tonusco.dev@gmail.com",
      };

      await sesClient.send(new SendEmailCommand(emailParams));
      console.log(`Email enviado a ${current.email} con decision: ${decision}`);

      const statusMessage = {
        requestId: current.requestId,
        statusId: statusId,
        decision: decision,
      };

      await sqsClient.send(
        new SendMessageCommand({
          QueueUrl: RESULT_QUEUE_URL,
          MessageBody: JSON.stringify(statusMessage),
        })
      );

      console.log(`Estado actualizado a solicitud ${current.requestId}`);
    }

    return { statusCode: 200, body: "Procesado exitosamente" };
  } catch (err) {
    console.error("Error procesando mensaje:", err);
    throw err;
  }
};