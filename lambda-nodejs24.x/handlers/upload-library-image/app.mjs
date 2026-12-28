import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { PutCommand, DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { fileTypeFromBuffer } from 'file-type';
import { v4 as uuid } from 'uuid';
import Sharp from 'sharp';
import { getEventBody, jsonCorsResponse } from 'utils';

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

export const lambdaHandler = async (event) => {
    const payload = getEventBody(event);

    const { userId, imageBase64 } = payload;

    try {
        const bucketName = 'elizas-jigsaws--puzzle-images';

        // Generate a buffer from the uploaded image
        const buffer = Buffer.from(imageBase64, 'base64');

        // Extract file information
        const fileInfo = await fileTypeFromBuffer(buffer);
        const fileName = uuid();
        const fileNameWithExt = `${fileName}.${fileInfo.ext}`;

        // Instantiate the S3 client
        const client = new S3Client();

        // Create a Sharp instance from the image buffer
        const sharpInstance = new Sharp(buffer);

        // Place the original file in the S3 bucket
        const S3OrigFileKey = `original-image/${fileNameWithExt};`
        let S3PutCommand = new PutObjectCommand({
            Bucket: bucketName,
            Key: S3OrigFileKey,
            Body: buffer,
        });

        await client.send(S3PutCommand);

        // Resize the image and store it in S3
        const resized = await sharpInstance.resize(200).png().toBuffer();
        const S3GalleryFileKey = `gallery-image/${fileNameWithExt}`;

        S3PutCommand = new PutObjectCommand({
            Bucket: bucketName,
            Key: S3GalleryFileKey,
            Body: resized,
        });

        await client.send(S3PutCommand);

        const s3OrigUrl = `https://${bucketName}.s3.eu-west-2.amazonaws.com/${S3OrigFileKey}`;
        const s3GalleryUrl = `https://${bucketName}.s3.eu-west-2.amazonaws.com/${S3GalleryFileKey}`;

        // Add a DB table entry
        const dynamoPutCommand = new PutCommand({
            TableName: 'elizas-jigsaws--puzzle-images',
            Item: {
                id: uuid(),
                userId: userId,
                imageName: fileNameWithExt,
                s3OriginalImageUrl: s3OrigUrl,
                s3GalleryImageUrl: s3GalleryUrl,
                dateCreated: new Date().toUTCString()
            },
        });

        await docClient.send(dynamoPutCommand);

        // Return a response with our S3 URLs 
        const responseData = {
            message: 'Image uploaded successfully',
            origImageUrl: s3OrigUrl,
            galleryImageUrl: s3GalleryUrl,
        };

        return jsonCorsResponse(200, responseData);
    } catch (e) {
        console.error(e)
        return {
            statusCode: 501,
            headers: {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Methods': 'POST',
            },
            body: JSON.stringify({
                message: 'The handler threw an error',
            }),
        };
    }

};