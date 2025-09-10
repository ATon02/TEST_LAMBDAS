import { handler } from "../index.mjs";
import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";

class MockSESClient {
  constructor() {
    this.send = jasmine.createSpy("send");
  }
}

describe("Lambda SendEmailChangeStatus", () => {
  let mockSend;

  beforeEach(() => {
    mockSend = jasmine.createSpy("send").and.returnValue(
      Promise.resolve({ MessageId: "12345" })
    );
    spyOn(SESClient.prototype, "send").and.callFake(mockSend);
    spyOn(SendEmailCommand.prototype, "constructor").and.callThrough();
  });

  afterEach(() => {
    mockSend.calls.reset();
  });

  it("debería enviar correo cuando recibe evento SQS válido", async () => {
    const event = {
      Records: [
        {
          body: JSON.stringify({
            email: "test@example.com",
            requestId: 42,
            status: "Aprobado",
          }),
        },
      ],
    };

    const response = await handler(event);

    expect(SESClient.prototype.send).toHaveBeenCalledTimes(1);
    expect(response).toEqual({
      statusCode: 200,
      body: "Mensajes procesados",
    });
  });

  it("debería manejar error al enviar correo", async () => {
    mockSend.and.returnValue(Promise.reject(new Error("SES down")));

    const event = {
      Records: [
        {
          body: JSON.stringify({
            email: "fail@example.com",
            requestId: 99,
            status: "Rechazado",
          }),
        },
      ],
    };

    const response = await handler(event);

    expect(SESClient.prototype.send).toHaveBeenCalledTimes(1);
    expect(response).toEqual({
      statusCode: 200,
      body: "Mensajes procesados",
    });
  });
});
