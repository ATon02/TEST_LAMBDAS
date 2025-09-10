import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";

const sesClient = new SESClient({ region: "us-east-1" });

export const handler = async (event) => {
    console.log("Evento recibido de SQS:", JSON.stringify(event));

    for (const record of event.Records) {
        const body = JSON.parse(record.body);
        const { email, requestId, status } = body;

        const params = {
            Destination: { ToAddresses: [email] },
            Message: {
                Body: { Text: { Data: `Hola, tu solicitud con ID ${requestId} ha cambiado a estado ${status}.` } },
                Subject: { Data: `Estado de tu solicitud #${requestId}` }
            },
            Source: "anderson.tonusco.dev@gmail.com"
        };

        try {
            const result = await sesClient.send(new SendEmailCommand(params));
            console.log("Correo enviado:", result.MessageId);
        } catch (err) {
            console.error("Error enviando correo:", err);
        }
    }

    return { statusCode: 200, body: "Mensajes procesados" };
};