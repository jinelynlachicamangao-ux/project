<?php

$host = '127.0.0.1';
$db   = '3dprojectdb';
$user = 'root';
$pass = '';

try {
    return new PDO(
        "mysql:host=$host;dbname=$db;charset=utf8mb4",
        $user,
        $pass,
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION
        ]
    );
} catch (PDOException $e) {
    throw $e;
}

