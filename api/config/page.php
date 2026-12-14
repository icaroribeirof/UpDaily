<?php
require_once __DIR__.'/bootstrap.php';
function requirePageAuth():void{if(!userId()){header('Location: login.php');exit;}}
function redirectIfAuthenticated():void{if(userId()){header('Location: dashboard.php');exit;}}
