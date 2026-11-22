import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { PutCommand, DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import bcrypt from "bcrypt";
import { v4 as uuidv4 } from "uuid";
import { getEventBody, jsonCorsResponse } from 'utils';

export const lambdaHandler = async (event) => {
  const payload = getEventBody(event);

  const { username, password, isAdmin } = payload;

  try {
    var salt = await bcrypt.genSalt();
    var hashedPassword = await bcrypt.hash(password, salt);

    const command = new PutCommand({
      TableName: "ElizasJigsaws_Users",
      Item: {
        Id: uuidv4(),
        Username: username,
        Password: hashedPassword,
        IsAdmin: isAdmin,
      },
    });

    const client = new DynamoDBClient({});
    const docClient = DynamoDBDocumentClient.from(client);
    const response = await docClient.send(command);

    return jsonCorsResponse(200, "User created successfully.");
  } catch (err) {
    console.error(err);
    return jsonCorsResponse(500, "User creation failed.");
  }
};