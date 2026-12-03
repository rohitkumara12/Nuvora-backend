import { Request, Response, NextFunction } from "express";
import { AppError } from "./appError";

export function errorHandler(
    err : Error,
    req : Request,
    res : Response,
    next : NextFunction,
) { 
    if (err instanceof AppError){
        return res.status(err.status).json({
            message : err.message,
        });
    }

    console.error(err)

    return res.status(500).json({
        message : "Internal server error",
    });
    
}