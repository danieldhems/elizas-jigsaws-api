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

    const {
        userId,
        imageBase64,
        viewportWidth,
        viewportHeight
    } = payload;

    try {
        if (!viewportWidth || parseInt(viewportWidth) === Number.isNaN()) {
            throw new Error("LambdaHandler error: viewportWidth was either not provided, or couldn't be converted to a number");
        }

        if (!viewportHeight || parseInt(viewportHeight) === Number.isNaN()) {
            throw new Error("LambdaHandler error: viewportHeight was either not provided, or couldn't be converted to a number");
        }

        const buffer = Buffer.from(imageBase64, 'base64');

        /**
         * Store the original image in S3 
         */

        const fileInfo = await fileTypeFromBuffer(buffer);
        const fileName = uuid();
        const fileNameWithExt = `${fileName}.${fileInfo.ext}`;

        const bucketName = 'elizas-jigsaws--puzzle-images';

        let S3OrigFileKey,
            S3PuzzleCreatorPreviewFileKey,
            S3GalleryFileKey;

        const client = new S3Client();

        S3OrigFileKey = `original-image/${fileNameWithExt};`

        let S3PutCommand = new PutObjectCommand({
            Bucket: bucketName,
            Key: S3OrigFileKey,
            Body: buffer,
        });

        await client.send(S3PutCommand);

        /**
         * Instantiate a Sharp instance from the image
         */

        const sharpInstance = new Sharp(buffer);

        /**
         * Resize the image for the puzzle creator screen preview and sgtore it in S3
         */

        let targetWidth = null, targetHeight = null;

        if (viewportWidth < viewportHeight) {
            targetWidth = Math.floor(viewportWidth / 2);
        } else if (viewportHeight < viewportWidth) {
            targetHeight = Math.floor(viewportHeight / 2);
        } else if (viewportWidth === viewportHeight) {
            targetHeight = Math.floor(viewportHeight / 2);
        }

        const puzzleCreatorImageBuffer = await sharpInstance.resize(targetWidth, targetHeight).toBuffer();
        S3PuzzleCreatorPreviewFileKey = `puzzle-creator-image/${fileNameWithExt}`;

        S3PutCommand = new PutObjectCommand({
            Bucket: bucketName,
            Key: S3PuzzleCreatorPreviewFileKey,
            Body: puzzleCreatorImageBuffer,
        });

        await client.send(S3PutCommand);

        /** 
         * Resize the image for the user's library and store it in S3
         */

        const resized = await sharpInstance.resize(200).png().toBuffer();
        S3GalleryFileKey = `gallery-image/${fileNameWithExt}`;

        S3PutCommand = new PutObjectCommand({
            Bucket: bucketName,
            Key: S3GalleryFileKey,
            Body: resized,
        });

        await client.send(S3PutCommand);

        // Construct the S3 URLs for our images
        const s3OrigUrl = `https://${bucketName}.s3.eu-west-2.amazonaws.com/${S3OrigFileKey}`;
        const s3PuzzleCreatorUrl = `https://${bucketName}.s3.eu-west-2.amazonaws.com/${S3PuzzleCreatorPreviewFileKey}`;
        const s3GalleryUrl = `https://${bucketName}.s3.eu-west-2.amazonaws.com/${S3GalleryFileKey}`;

        const dynamoPutCommand = new PutCommand({
            TableName: 'elizas-jigsaws--puzzle-images',
            Item: {
                id: uuid(),
                userId: userId,
                imageName: fileNameWithExt,
                s3OriginalImageUrl: s3OrigUrl,
                s3PuzzleCreatorImageUrl: s3PuzzleCreatorUrl,
                s3GalleryUrl: s3GalleryUrl,
                dateCreated: new Date().toUTCString()
            },
        });

        await docClient.send(dynamoPutCommand);

        const responseData = {
            message: 'OK',
            origImageUrl: s3OrigUrl,
            puzzleCreatorImageUrl: s3PuzzleCreatorUrl,
            galleryImageUrl: s3GalleryUrl,
        };

        return jsonCorsResponse(200, responseData);
    } catch (e) {
        console.error(e)
        return jsonCorsResponse(500, e);
    }
};