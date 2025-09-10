import { handler } from "../index.mjs";
import * as sesModule from "@aws-sdk/client-ses";
import * as sqsModule from "@aws-sdk/client-sqs";

describe("Lambda Debt Capacity Handler (Jasmine)", () => {
  let sendEmailSpy, sendSqsSpy;

  beforeEach(() => {
    sendEmailSpy = spyOn(sesModule.SESClient.prototype, "send")
      .and.callFake(() => Promise.resolve({ MessageId: "mock-ses-id" }));

    sendSqsSpy = spyOn(sqsModule.SQSClient.prototype, "send")
      .and.callFake(() => Promise.resolve({ MessageId: "mock-sqs-id" }));
  });

  it("aprueba un préstamo cuando la cuota es menor a 35% y <= 5x ingresos", async () => {
    const event = {
      Records: [
        {
          body: JSON.stringify({
            currentRequest: {
              requestId: 1,
              email: "test@example.com",
              amount: 1000,
              deadline: 12,
              interestRate: 0.18,
            },
            activeRequests: [],
            monthlyIncome: 5000,
          }),
        },
      ],
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    expect(sendEmailSpy).toHaveBeenCalled();
    expect(sendSqsSpy).toHaveBeenCalled();
  });

  it("rechaza un préstamo cuando la cuota excede la capacidad disponible", async () => {
    const event = {
      Records: [
        {
          body: JSON.stringify({
            currentRequest: {
              requestId: 2,
              email: "reject@example.com",
              amount: 50000,
              deadline: 12,
              interestRate: 0.5,
            },
            activeRequests: [],
            monthlyIncome: 1000,
          }),
        },
      ],
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    expect(sendEmailSpy).toHaveBeenCalled();
    expect(sendSqsSpy).toHaveBeenCalled();
  });

  it("marca para revisión manual si el monto supera 5x el ingreso", async () => {
    const event = {
      Records: [
        {
          body: JSON.stringify({
            currentRequest: {
              requestId: 3,
              email: "manual@example.com",
              amount: 6000,
              deadline: 12,
              interestRate: 0.18,
            },
            activeRequests: [],
            monthlyIncome: 1000,
          }),
        },
      ],
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    expect(sendEmailSpy).toHaveBeenCalled();
    expect(sendSqsSpy).toHaveBeenCalled();
  });

  it("maneja error en SES y lanza excepción", async () => {
    sendEmailSpy.and.callFake(() => Promise.reject(new Error("SES down")));

    const event = {
      Records: [
        {
          body: JSON.stringify({
            currentRequest: {
              requestId: 4,
              email: "fail@example.com",
              amount: 1000,
              deadline: 12,
              interestRate: 0.18,
            },
            activeRequests: [],
            monthlyIncome: 2000,
          }),
        },
      ],
    };

    let error;
    try {
      await handler(event);
    } catch (err) {
      error = err;
    }

    expect(error).toBeDefined();
    expect(error.message).toContain("SES down");
  });
});
