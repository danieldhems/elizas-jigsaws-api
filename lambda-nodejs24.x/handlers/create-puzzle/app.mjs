import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { GetCommand, UpdateCommand, DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { fileTypeFromBuffer } from 'file-type';
import { v4 as uuid } from 'uuid';
import Sharp from 'sharp';
import { getEventBody, jsonCorsResponse } from 'utils';

export const lambdaHandler = async (event) => {
    const payload = getEventBody(event);

    const {
        userId,
        imageId,
        puzzleWidth,
        puzzleHeight
    } = payload;

    try {
        if (!puzzleWidth || parseInt(puzzleWidth) === Number.isNaN()) {
            throw new Error("LambdaHandler error: puzzleWidth was either not provided, or couldn't be converted to a number");
        }

        if (!puzzleHeight || parseInt(puzzleHeight) === Number.isNaN()) {
            throw new Error("LambdaHandler error: puzzleHeight was either not provided, or couldn't be converted to a number");
        }

        const dynamoDBclient = new DynamoDBClient({});
        const docClient = DynamoDBDocumentClient.from(dynamoDBclient);

        const getCommand = new GetCommand({
            TableName: 'elizas-jigsaws--puzzle-images',
            Key: {
                'id': imageId
            },
        });

        const imageRecord = await docClient.send(getCommand);
        const {
            s3OriginalImageUrl,
            imageName,
        } = imageRecord.Item;

        console.log('original image record retrieved', imageRecord);

        const bucketName = 'elizas-jigsaws--puzzle-images';

        const response = await fetch(imageRecord.Item.s3OriginalImageUrl);
        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        /**
         * Instantiate a Sharp instance from the image
         */

        const sharpInstance = new Sharp(buffer);

        /** 
         * Resize the image for the user's library and store it in S3
         */

        const resized = await sharpInstance.resize(puzzleWidth, puzzleHeight).png().toBuffer();
        const S3PuzzleImageFileKey = `puzzle-image/${imageName}`;

        const client = new S3Client();

        const S3PutCommand = new PutObjectCommand({
            Bucket: bucketName,
            Key: S3PuzzleImageFileKey,
            Body: resized,
        });

        await client.send(S3PutCommand);

        // Construct the S3 URLs for our images
        const s3PuzzleImageUrl = `https://${bucketName}.s3.eu-west-2.amazonaws.com/${S3PuzzleImageFileKey}`;

        const dynamoUpdateCommand = new UpdateCommand({
            TableName: 'elizas-jigsaws--puzzle-images',
            Key: {
                id: imageId,
            },
            Item: {
                id: uuid(),
                userId: userId,
                s3PuzzleImageUrl: s3PuzzleImageUrl,
            },
        });

        const updateResult = await docClient.send(dynamoUpdateCommand);
        console.log('update result', updateResult)

        const responseData = {
            message: 'OK',
            puzzleImageUrl: s3PuzzleImageUrl,
        };

        return jsonCorsResponse(200, responseData);
    } catch (e) {
        console.error(e)
        return jsonCorsResponse(500, e);
    }
};